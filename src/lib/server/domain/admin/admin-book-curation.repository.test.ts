import Database from "bun:sqlite";
import {eq} from "drizzle-orm";
import * as schema from "@/lib/server/database/schema";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {MediaType, PrivacyType, Status, UpdateType} from "@/lib/utils/enums";
import type {ImageUrlValidationResult} from "@/lib/server/core/images/image-saver";
import {createDrizzleClient, migrateDatabase} from "@/lib/server/database/sqlite";
import {runAdminBooksQuery} from "@/lib/server/domain/mcp/sql-query/admin-books-query";
import {AdminBookCurationRepository} from "@/lib/server/domain/admin/admin-book-curation.repository";
import {reconcileBookCurationOnCoverUpdated} from "@/lib/server/domain/maintenance/book-curation-reconciliation";


const dbContext = vi.hoisted(() => ({ db: undefined as unknown as ReturnType<typeof createDrizzleClient> }));
vi.mock("@/lib/server/database/db", () => ({
    get db() {
        return dbContext.db;
    },
}));


describe("AdminBookCurationRepository", () => {
    let sqlite: Database;

    beforeEach(() => {
        sqlite = new Database(":memory:");
        dbContext.db = createDrizzleClient(sqlite);
        migrateDatabase(dbContext.db, { migrationsFolder: "./drizzle" });
        sqlite.run("PRAGMA foreign_keys = ON");

        dbContext.db.insert(schema.user).values([
            { id: 1, name: "alice", email: "alice@example.invalid", emailVerified: true, createdAt: "2026-01-01", updatedAt: "2026-01-01" },
            { id: 2, name: "bob", email: "bob@example.invalid", emailVerified: true, createdAt: "2026-01-01", updatedAt: "2026-01-01" },
        ]).run();

        dbContext.db.insert(schema.books).values([
            { id: 10, apiId: "work-a", name: "Dune", imageCover: "dune-en.jpg", pages: 412, language: "en", publishers: "Chilton", releaseDate: "1965-08-01" },
            {
                id: 20,
                apiId: "work-b",
                name: "Dune (Edition Française)",
                imageCover: "dune-fr.jpg",
                pages: 720,
                language: "fr",
                publishers: "Robert Laffont",
                releaseDate: "2020-01-01",
            },
        ]).run();
    });

    afterEach(() => {
        sqlite.close();
        dbContext.db = undefined as unknown as ReturnType<typeof createDrizzleClient>;
    });

    it("queries only book catalog and curation tables via isolated read-only SQL", async () => {
        dbContext.db.insert(schema.booksAuthors).values({ mediaId: 10, name: "Frank Herbert" }).run();
        dbContext.db.insert(schema.booksList).values({
            userId: 1,
            mediaId: 10,
            status: Status.COMPLETED,
            customTitle: "Dune",
            customPages: 412,
        }).run();

        const res = await runAdminBooksQuery({
            userId: 1,
            maxRows: 50,
            sql: `SELECT b.id, b.name, b.users_count, a.name AS author
                  FROM books b
                  LEFT JOIN books_authors a ON a.media_id = b.id
                  ORDER BY b.id`,
        }, sqlite);

        expect(res.columns).toEqual(["id", "name", "users_count", "author"]);
        expect(res.rows).toEqual([
            [10, "Dune", 1, "Frank Herbert"],
            [20, "Dune (Edition Française)", 0, null],
        ]);

        // Auth/user tables are excluded from the catalog snapshot
        await expect(runAdminBooksQuery({
            userId: 1,
            maxRows: 10,
            sql: "SELECT * FROM user",
        }, sqlite)).rejects.toThrow(/no such table/i);
    });

    it("directly updates book genres and synopses, logs direct edits, and keeps review markers explicit", async () => {
        dbContext.db.insert(schema.booksGenre).values({ mediaId: 10, name: "Classic" }).run();

        // Updating without markReviewedBookIds must NOT mark books reviewed
        const updated = AdminBookCurationRepository.updateBooksMetadata({
            updates: [
                { bookId: 10, genres: ["Science-Fiction", "Classic"], synopsis: "Set on the desert planet Arrakis." },
                { bookId: 20, synopsis: "" },
                { bookId: 999, genres: ["Fantasy"] },
            ],
        });

        expect(updated).toEqual({
            updatedCount: 2,
            reviewedCount: 0,
            skipped: [{ bookId: 999, reason: "book_not_found" }],
        });
        expect(dbContext.db.select().from(schema.bookCurationReview).all()).toEqual([]);

        // Only book #10 actually changed (book #20 synopsis was already null -> null), so 1 direct edit is logged
        const editsInbox = await AdminBookCurationRepository.getBookCurationInbox({ view: "edits" });
        expect(editsInbox).toMatchObject({
            kind: "edits",
            total: 1,
            directEditsCount: 1,
            catalogHealth: {
                totalBooks: 2,
                reviewedBooks: 0,
                booksWithCovers: 2,
                booksWithGenres: 1,
                booksWithSynopsis: 1,
            },
            items: [{
                bookId: 10,
                synopsisUpdated: true,
                previousGenres: ["Classic"],
                nextGenres: ["Science-Fiction", "Classic"],
                previousSynopsis: null,
                nextSynopsis: "Set on the desert planet Arrakis.",
            }],
        });

        // Explicit markReviewedBookIds records the checkpoint
        const marked = AdminBookCurationRepository.updateBooksMetadata({ markReviewedBookIds: [10, 20] });
        expect(marked).toEqual({ updatedCount: 0, reviewedCount: 2, skipped: [] });

        const genres = dbContext.db.select({ name: schema.booksGenre.name })
            .from(schema.booksGenre)
            .where(eq(schema.booksGenre.mediaId, 10))
            .all()
            .map(row => row.name)
            .sort();
        expect(genres).toEqual(["Classic", "Science-Fiction"]);

        const dune = dbContext.db.select({ synopsis: schema.books.synopsis }).from(schema.books).where(eq(schema.books.id, 10)).get()!;
        const duneFr = dbContext.db.select({ synopsis: schema.books.synopsis }).from(schema.books).where(eq(schema.books.id, 20)).get()!;
        expect(dune.synopsis).toBe("Set on the desert planet Arrakis.");
        expect(duneFr.synopsis).toBeNull();

        expect(dbContext.db.select().from(schema.bookCurationReview).all()).toHaveLength(2);

        const reset = AdminBookCurationRepository.updateBooksMetadata({ resetReviewed: true });
        expect(reset).toEqual({ skipped: [], updatedCount: 0, reviewedCount: 0, resetClearedCount: 2 });
        expect(dbContext.db.select().from(schema.bookCurationReview).all()).toEqual([]);
    });

    it("stages book merges, author merges, and covers, enforces dismiss protection, and reconciles on approval/merge", async () => {
        dbContext.db.insert(schema.books).values([
            { id: 30, apiId: "work-c", name: "Dune Messiah", pages: 256, imageCover: "default.jpg" },
            { id: 40, apiId: "work-d", name: "Foundation", pages: 244, imageCover: "default.jpg" },
        ]).run();
        dbContext.db.insert(schema.booksAuthors).values([
            { mediaId: 10, name: "Frank Herbert" },
            { mediaId: 10, name: "FRANK HERBERT" },
            { mediaId: 20, name: "Frank Herbert " },
            { mediaId: 30, name: "Herbert, Frank" },
        ]).run();

        const coverValidations = new Map<number, ImageUrlValidationResult>([
            [4, { ok: true, width: 400, height: 600 }],
            [6, { ok: false, reason: "invalid_cover_url" }],
            [7, { ok: false, reason: "cover_too_small", width: 128, height: 184 }],
            [8, { ok: false, reason: "placeholder_cover" }],
        ]);

        // Include a nonexistent author ("Ghost Herbert") alongside real variants to verify it gets stripped
        const staged = AdminBookCurationRepository.proposeBookCuration({
            proposals: [
                { kind: "book_merge", targetBookId: 10, sourceBookIds: [20], reason: "French edition of Dune." },
                { kind: "book_merge", targetBookId: 10, sourceBookIds: [999], reason: "Missing book." },
                {
                    kind: "author_merge",
                    targetName: "Frank Herbert",
                    sourceNames: ["FRANK HERBERT", "Frank Herbert ", "Herbert, Frank", "Ghost Herbert"],
                },
                { kind: "author_merge", targetName: "Isaac Asimov", sourceNames: ["I. Asimov"] },
                { kind: "book_cover", bookId: 30, imageUrl: "https://example.com/dune-messiah.jpg", reason: "Clean cover." },
                { kind: "book_cover", bookId: 10, imageUrl: "https://example.com/dune.jpg", reason: "Already has cover." },
                { kind: "book_cover", bookId: 40, imageUrl: "https://example.com/broken.jpg", reason: "Broken URL." },
                { kind: "book_cover", bookId: 40, imageUrl: "https://example.com/tiny.jpg", reason: "Tiny thumb." },
                { kind: "book_cover", bookId: 40, imageUrl: "https://example.com/placeholder.png", reason: "Placeholder." },
            ],
            markReviewedBookIds: [40],
        }, coverValidations);

        expect(staged.createdCount).toBe(3);
        expect(staged.reviewedCount).toBe(1);
        expect(staged.skipped).toEqual([
            { index: 1, kind: "book_merge", reason: "book_not_found" },
            { index: 3, kind: "author_merge", reason: "author_not_found" },
            { index: 5, kind: "book_cover", reason: "cover_already_set" },
            { index: 6, kind: "book_cover", reason: "invalid_cover_url" },
            { index: 7, kind: "book_cover", reason: "cover_too_small", width: 128, height: 184 },
            { index: 8, kind: "book_cover", reason: "placeholder_cover" },
        ]);

        // Book merges tab
        const bookMerges = await AdminBookCurationRepository.getBookCurationInbox({ view: "book-merges" });
        expect(bookMerges).toMatchObject({
            kind: "book-merges",
            total: 1,
            pendingCoversCount: 1,
            pendingBookMergesCount: 1,
            pendingAuthorMergesCount: 1,
            items: [{ targetBookId: 10, reason: "French edition of Dune.", books: [{ id: 10 }, { id: 20 }] }],
        });

        // Author merges tab hydrates live book counts
        const authorMerges = await AdminBookCurationRepository.getBookCurationInbox({ view: "author-merges" });
        expect(authorMerges).toMatchObject({
            kind: "author-merges",
            total: 1,
            items: [{
                reason: null,
                targetName: "Frank Herbert",
                targetBookCount: 1,
                sources: [
                    { name: "FRANK HERBERT", bookCount: 1 },
                    { name: "Frank Herbert ", bookCount: 1 },
                    { name: "Herbert, Frank", bookCount: 1 },
                ],
            }],
        });

        // Covers tab preserves validated pixel dimensions
        const covers = await AdminBookCurationRepository.getBookCurationInbox({ view: "covers" });
        expect(covers).toMatchObject({
            kind: "covers",
            total: 1,
            items: [{ bookId: 30, width: 400, height: 600, imageUrl: "https://example.com/dune-messiah.jpg", book: { id: 30, name: "Dune Messiah" } }],
        });

        // Dismissing book merge prevents re-proposing even with swapped target/source
        const bookMergeId = bookMerges.kind === "book-merges" ? bookMerges.items[0].id : 0;
        expect(AdminBookCurationRepository.dismissSuggestion(bookMergeId)).toBe(true);
        expect(AdminBookCurationRepository.dismissSuggestion(bookMergeId)).toBe(false);

        const reProposed = AdminBookCurationRepository.proposeBookCuration({
            proposals: [{ kind: "book_merge", targetBookId: 20, sourceBookIds: [10], reason: "Swapped." }],
        });
        expect(reProposed.createdCount).toBe(0);
        expect(reProposed.skipped).toEqual([{ index: 0, kind: "book_merge", reason: "already_dismissed" }]);

        // Merging authors deduplicates book #10/#20, updates #30, and cleans up the satisfied author_merge suggestion
        const mergedAuthors = AdminBookCurationRepository.mergeAuthors("Frank Herbert", ["FRANK HERBERT", "Frank Herbert ", "Herbert, Frank"]);
        expect(mergedAuthors).toEqual({
            targetName: "Frank Herbert",
            mergedAuthorCount: 3,
            updatedBooksCount: 3,
        });

        const afterAuthorMerge = await AdminBookCurationRepository.getBookCurationInbox({ view: "author-merges" });
        expect(afterAuthorMerge).toMatchObject({ total: 0, pendingAuthorMergesCount: 0, items: [] });

        // Second cover for the same book is skipped while one is pending; once dismissed, same URL stays blocked but a new URL is accepted
        const secondCoverWhilePending = AdminBookCurationRepository.proposeBookCuration({
            proposals: [{ kind: "book_cover", bookId: 30, imageUrl: "https://example.com/dune-messiah-v2.jpg" }],
        });
        expect(secondCoverWhilePending.skipped).toEqual([{ index: 0, kind: "book_cover", reason: "already_pending" }]);

        const coverId = covers.kind === "covers" ? covers.items[0].id : 0;
        expect(AdminBookCurationRepository.dismissSuggestion(coverId)).toBe(true);

        const retryCovers = AdminBookCurationRepository.proposeBookCuration({
            proposals: [
                { kind: "book_cover", bookId: 30, imageUrl: "https://example.com/dune-messiah.jpg" },
                { kind: "book_cover", bookId: 30, imageUrl: "https://example.com/dune-messiah-v2.jpg" },
            ],
        });
        expect(retryCovers.createdCount).toBe(1);
        expect(retryCovers.skipped).toEqual([{ index: 0, kind: "book_cover", reason: "already_dismissed" }]);

        // Updating a cover cleans up pending cover suggestions for that book
        reconcileBookCurationOnCoverUpdated(30);
        const afterCover = await AdminBookCurationRepository.getBookCurationInbox({ view: "covers" });
        expect(afterCover).toMatchObject({ total: 0, pendingCoversCount: 0, items: [] });

        // Catalog search shows normalized author
        const catalog = await AdminBookCurationRepository.getBookCurationInbox({ view: "catalog", search: "#30" });
        expect(catalog).toMatchObject({
            kind: "catalog",
            total: 1,
            items: [{ id: 30, name: "Dune Messiah", authors: "Frank Herbert" }],
        });
    });

    it("merges duplicate books while preserving user edition snapshots and resolving overlaps", () => {
        dbContext.db.insert(schema.booksList).values({
            userId: 1,
            mediaId: 20,
            status: Status.COMPLETED,
            actualPage: 720,
            total: 720,
            rating: 9,
            customTitle: "Dune (Edition Française)",
            customPages: 720,
            customPublisher: "Robert Laffont",
            customReleaseDate: "2020-01-01",
            customLanguage: "fr",
            customCover: null,
        }).run();

        dbContext.db.insert(schema.booksList).values([
            {
                userId: 2,
                mediaId: 10,
                status: Status.COMPLETED,
                actualPage: 412,
                total: 412,
                rating: 8,
                customTitle: "Dune",
                customPages: 412,
                customPublisher: "Chilton",
                customReleaseDate: "1965-08-01",
                customLanguage: "en",
                customCover: null,
            },
            {
                userId: 2,
                mediaId: 20,
                status: Status.PLANNED,
                actualPage: 0,
                total: 0,
                customTitle: "Dune (Edition Française)",
                customPages: 720,
                customPublisher: "Robert Laffont",
                customReleaseDate: "2020-01-01",
                customLanguage: "fr",
                customCover: null,
            },
        ]).run();

        const bobListRows = dbContext.db.select().from(schema.booksList).where(eq(schema.booksList.userId, 2)).all();
        const [tag] = dbContext.db.insert(schema.mediaTags).values({ userId: 2, mediaType: MediaType.BOOKS, name: "Sci-Fi" }).returning().all();
        dbContext.db.insert(schema.booksTags).values(bobListRows.map(row => ({ listId: row.id, tagId: tag.id }))).run();

        dbContext.db.insert(schema.userMediaMonthlyActivity).values([
            {
                userId: 2,
                mediaId: 10,
                mediaType: MediaType.BOOKS,
                monthBucket: "2026-02",
                progressGained: 200,
                redoGained: 0,
                hadCompletion: false,
                lastActivityAt: "2026-02-10T10:00:00.000Z",
            },
            {
                userId: 2,
                mediaId: 20,
                mediaType: MediaType.BOOKS,
                monthBucket: "2026-02",
                progressGained: 150,
                redoGained: 1,
                hadCompletion: true,
                lastActivityAt: "2026-02-20T10:00:00.000Z",
            },
        ]).run();

        const [col] = dbContext.db.insert(schema.collections).values({ ownerId: 2, title: "Classics", privacy: PrivacyType.PUBLIC }).returning().all();
        dbContext.db.insert(schema.collectionItems).values([
            { collectionId: col.id, mediaType: MediaType.BOOKS, mediaId: 10, orderIndex: 1 },
            { collectionId: col.id, mediaType: MediaType.BOOKS, mediaId: 20, orderIndex: 2 },
        ]).run();

        dbContext.db.insert(schema.userMediaUpdate).values({
            userId: 1,
            mediaId: 20,
            mediaType: MediaType.BOOKS,
            mediaName: "Dune (Edition Française)",
            updateType: UpdateType.STATUS,
            payload: { old_value: null, new_value: Status.COMPLETED },
        }).run();

        dbContext.db.insert(schema.profileCustom).values({
            userId: 2,
            key: "highlightedMedia",
            value: {
                overview: { mode: "curated", title: "Favs", items: [{ mediaType: MediaType.BOOKS, mediaId: 10 }, { mediaType: MediaType.BOOKS, mediaId: 20 }] },
                [MediaType.BOOKS]: { mode: "curated", title: "Books", items: [{ mediaType: MediaType.BOOKS, mediaId: 20 }] },
            },
        }).run();

        const preview = AdminBookCurationRepository.getBookMergePreview(10, [20]);
        expect(preview).toEqual({
            movedListEntries: 1,
            movedActivities: 0,
            mergedActivities: 1,
            movedCollectionItems: 1,
            overlappingUsers: [{ id: 2, name: "bob" }],
        });

        const result = AdminBookCurationRepository.mergeBooks(10, [20]);
        expect(result).toEqual({
            targetBookId: 10,
            mergedBookCount: 1,
            movedListEntries: 1,
            duplicateListEntriesRemoved: 1,
            recomputeStatsUserIds: [2],
        });

        expect(dbContext.db.select().from(schema.books).all().map(b => b.id)).toEqual([10]);

        const aliceEntry = dbContext.db.select().from(schema.booksList).where(eq(schema.booksList.userId, 1)).get()!;
        expect(aliceEntry).toMatchObject({
            mediaId: 10,
            customTitle: "Dune (Edition Française)",
            customPages: 720,
            customPublisher: "Robert Laffont",
            customReleaseDate: "2020-01-01",
            customLanguage: "fr",
        });
        expect(aliceEntry.customCover).toContain("dune-fr.jpg");

        const bobEntries = dbContext.db.select().from(schema.booksList).where(eq(schema.booksList.userId, 2)).all();
        expect(bobEntries).toHaveLength(1);
        expect(bobEntries[0].customTitle).toBe("Dune");
        expect(bobEntries[0].customCover).toBeNull();

        const bobActivity = dbContext.db.select().from(schema.userMediaMonthlyActivity).where(eq(schema.userMediaMonthlyActivity.userId, 2)).all();
        expect(bobActivity).toHaveLength(1);
        expect(bobActivity[0]).toMatchObject({ mediaId: 10, progressGained: 350, redoGained: 1, hadCompletion: true });

        const colItems = dbContext.db.select().from(schema.collectionItems).where(eq(schema.collectionItems.collectionId, col.id)).all();
        expect(colItems).toHaveLength(1);
        expect(colItems[0]).toMatchObject({ mediaId: 10, orderIndex: 1 });

        const updates = dbContext.db.select().from(schema.userMediaUpdate).all();
        expect(updates[0].mediaId).toBe(10);

        const highlighted = dbContext.db.select().from(schema.profileCustom).where(eq(schema.profileCustom.userId, 2)).get()!;
        expect(highlighted.value.overview.items).toEqual([{ mediaType: MediaType.BOOKS, mediaId: 10 }]);
        expect(highlighted.value[MediaType.BOOKS].items).toEqual([{ mediaType: MediaType.BOOKS, mediaId: 10 }]);
    });

    it("keeps the richest or most recently updated entry when a user has overlapping books", () => {
        dbContext.db.insert(schema.booksList).values([
            {
                userId: 1,
                mediaId: 10,
                status: Status.PLANNED,
                actualPage: 0,
                total: 0,
                customTitle: "Dune",
                customPages: 412,
                addedAt: "2025-01-01 00:00:00",
            },
            {
                userId: 1,
                mediaId: 20,
                status: Status.COMPLETED,
                actualPage: 720,
                total: 720,
                rating: 9.5,
                comment: "Masterpiece",
                customTitle: "Dune (Edition Française)",
                customPages: 720,
                customLanguage: "fr",
                addedAt: "2026-01-01 00:00:00",
                lastUpdated: "2026-02-01 00:00:00",
            },
        ]).run();

        AdminBookCurationRepository.mergeBooks(10, [20]);

        const aliceRows = dbContext.db.select().from(schema.booksList).where(eq(schema.booksList.userId, 1)).all();
        expect(aliceRows).toHaveLength(1);
        expect(aliceRows[0]).toMatchObject({
            mediaId: 10,
            status: Status.COMPLETED,
            rating: 9.5,
            comment: "Masterpiece",
            customTitle: "Dune (Edition Française)",
            customPages: 720,
            customLanguage: "fr",
        });
        expect(aliceRows[0].customCover).toContain("dune-fr.jpg");
    });

    it("does not leak hidden monthly activity into visible buckets when merging mixed-visibility months", () => {
        dbContext.db.insert(schema.userMediaMonthlyActivity).values([
            {
                userId: 1,
                mediaId: 10,
                mediaType: MediaType.BOOKS,
                monthBucket: "2026-03",
                hidden: false,
                progressGained: 120,
                redoGained: 0,
                hadCompletion: false,
                lastActivityAt: "2026-03-10T10:00:00.000Z",
            },
            {
                userId: 1,
                mediaId: 20,
                mediaType: MediaType.BOOKS,
                monthBucket: "2026-03",
                hidden: true,
                progressGained: 400,
                redoGained: 1,
                hadCompletion: true,
                lastActivityAt: "2026-03-20T10:00:00.000Z",
            },
            {
                userId: 2,
                mediaId: 10,
                mediaType: MediaType.BOOKS,
                monthBucket: "2026-03",
                hidden: true,
                progressGained: 300,
                redoGained: 1,
                hadCompletion: true,
                lastActivityAt: "2026-03-05T10:00:00.000Z",
            },
            {
                userId: 2,
                mediaId: 20,
                mediaType: MediaType.BOOKS,
                monthBucket: "2026-03",
                hidden: false,
                progressGained: 90,
                redoGained: 0,
                hadCompletion: false,
                lastActivityAt: "2026-03-15T10:00:00.000Z",
            },
            {
                userId: 2,
                mediaId: 10,
                mediaType: MediaType.BOOKS,
                monthBucket: "2026-04",
                hidden: true,
                progressGained: 50,
                redoGained: 0,
                hadCompletion: false,
                lastActivityAt: "2026-04-01T10:00:00.000Z",
            },
            {
                userId: 2,
                mediaId: 20,
                mediaType: MediaType.BOOKS,
                monthBucket: "2026-04",
                hidden: true,
                progressGained: 75,
                redoGained: 1,
                hadCompletion: true,
                lastActivityAt: "2026-04-12T10:00:00.000Z",
            },
        ]).run();

        AdminBookCurationRepository.mergeBooks(10, [20]);

        const aliceMar = dbContext.db.select().from(schema.userMediaMonthlyActivity).where(eq(schema.userMediaMonthlyActivity.userId, 1)).all();
        expect(aliceMar).toHaveLength(1);
        expect(aliceMar[0]).toMatchObject({
            mediaId: 10,
            hidden: false,
            progressGained: 120,
            redoGained: 0,
            hadCompletion: false,
            lastActivityAt: "2026-03-10T10:00:00.000Z",
        });

        const bobActivities = dbContext.db.select().from(schema.userMediaMonthlyActivity).where(eq(schema.userMediaMonthlyActivity.userId, 2)).all();
        expect(bobActivities).toHaveLength(2);
        expect(bobActivities.find(a => a.monthBucket === "2026-03")).toMatchObject({
            mediaId: 10,
            hidden: false,
            progressGained: 90,
            redoGained: 0,
            hadCompletion: false,
            lastActivityAt: "2026-03-15T10:00:00.000Z",
        });
        expect(bobActivities.find(a => a.monthBucket === "2026-04")).toMatchObject({
            mediaId: 10,
            hidden: true,
            progressGained: 125,
            redoGained: 1,
            hadCompletion: true,
            lastActivityAt: "2026-04-12T10:00:00.000Z",
        });
    });

    it("remaps overlapping book_merge suggestions and drops book_cover suggestions for merged books", async () => {
        dbContext.db.insert(schema.books).values([
            { id: 30, apiId: "work-c", name: "Dune (Collector)", pages: 600, imageCover: "default.jpg" },
            { id: 40, apiId: "work-d", name: "Dune (Pocket)", pages: 500, imageCover: "default.jpg" },
        ]).run();

        // Overlapping suggestions: (10, 20), (20, 30), (10, 40), (20, 40), plus cover on #30
        AdminBookCurationRepository.proposeBookCuration({
            proposals: [
                { kind: "book_merge", targetBookId: 10, sourceBookIds: [20], reason: "A+B" },
                { kind: "book_merge", targetBookId: 20, sourceBookIds: [30], reason: "B+C" },
                { kind: "book_merge", targetBookId: 10, sourceBookIds: [40], reason: "A+D" },
                { kind: "book_merge", targetBookId: 20, sourceBookIds: [40], reason: "B+D duplicate after merge" },
                { kind: "book_cover", bookId: 30, imageUrl: "https://example.com/collector.jpg" },
            ],
        });

        AdminBookCurationRepository.mergeBooks(10, [20, 30]);

        const remaining = await AdminBookCurationRepository.getBookCurationInbox({ view: "book-merges" });
        expect(remaining).toMatchObject({
            kind: "book-merges",
            total: 1,
            pendingCoversCount: 0,
            pendingBookMergesCount: 1,
            items: [{ targetBookId: 10, reason: "A+D", books: [{ id: 10 }, { id: 40 }] }],
        });
    });
});
