import {eq} from "drizzle-orm";
import {MediaType, Status} from "@/shared/utils/enums";
import * as schema from "@/server/database/schema";
import {collectionItems, collections, dailyMediadle, movies, moviesActors, moviesList, user} from "@/server/database/schema";
import {afterEach, beforeEach, describe, expect, it, vi} from "bun:test";
import {getActiveTestDb, sqliteError, setupTestDb} from "@/server/database/test-db";
import * as adminBookCurationReads from "@/server/domain/admin/admin-book-curation.reads";
import * as adminBookCurationMutations from "@/server/domain/admin/admin-book-curation.mutations";
import * as mediaMaintenanceReads from "@/server/domain/maintenance/media-maintenance.reads";
import * as mediaMaintenanceMutations from "@/server/domain/maintenance/media-maintenance.mutations";
import {withTransaction} from "@/server/database/async-storage";


vi.mock("@/server/database/db", () => ({ getDb: () => getActiveTestDb() }));


describe("media maintenance", () => {
    const testDb = setupTestDb();

    beforeEach(() => {
        testDb.db.insert(user).values({
            id: 42,
            emailVerified: true,
            name: "maintenance-user",
            email: "maintenance@example.com",
            createdAt: "2024-01-01 00:00:00",
            updatedAt: "2024-01-01 00:00:00",
        }).run();
        testDb.db.insert(movies).values([
            { id: 100, apiId: 1000, duration: 120, name: "Movie 1", imageCover: "1.jpg" },
            { id: 101, apiId: 1001, duration: 90, name: "Movie 2", imageCover: "2.jpg" },
        ]).run();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("finds media absent from both user lists and collections", () => {
        testDb.db.insert(movies).values({
            id: 102,
            apiId: 1002,
            duration: 105,
            imageCover: "3.jpg",
            name: "Orphaned movie",
        }).run();
        testDb.db.insert(moviesList).values({
            id: 1,
            userId: 42,
            mediaId: 100,
            status: Status.COMPLETED,
        }).run();
        testDb.db.insert(collections).values({
            id: 1,
            ownerId: 42,
            title: "Movie collection",
        }).run();
        testDb.db.insert(collectionItems).values({
            mediaId: 101,
            orderIndex: 0,
            collectionId: 1,
            mediaType: MediaType.MOVIES,
        }).run();

        testDb.db.insert(moviesActors).values({ mediaId: 102, name: "Orphan actor" }).run();
        const tag = testDb.db.insert(schema.mediaTags).values({ userId: 42, mediaType: MediaType.MOVIES, name: "Keep" }).returning().get()!;
        testDb.db.insert(schema.moviesTags).values({ listId: 1, tagId: tag.id }).run();
        const orphanIds = mediaMaintenanceReads.getOrphanedMediaIds(MediaType.MOVIES);
        expect(orphanIds).toEqual([102]);

        withTransaction(() => mediaMaintenanceMutations.removeMediaByIds(MediaType.MOVIES, orphanIds));

        expect(testDb.db.select({ id: movies.id }).from(movies).all()).toEqual([{ id: 100 }, { id: 101 }]);
        expect(testDb.db.select().from(moviesActors).all()).toEqual([]);
        expect(testDb.db.select().from(schema.moviesTags).all()).toEqual([{ listId: 1, tagId: tag.id }]);
        expect(testDb.db.select().from(schema.mediaTags).all()).toEqual([tag]);
    });

    it.each([
        { date: "2026-09-09", mediaType: MediaType.MOVIES, protected: true },
        { date: "2026-09-10", mediaType: MediaType.MOVIES, protected: true },
        { date: "2026-09-08", mediaType: MediaType.MOVIES, protected: false },
        { date: "2026-09-09", mediaType: MediaType.SERIES, protected: false },
    ])("handles $mediaType daily game on $date during orphan cleanup", ({ date, mediaType, protected: isProtected }) => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date("2026-09-09T23:30:00Z"));

        testDb.db.insert(dailyMediadle).values({ mediaId: 100, mediaType, date }).run();

        withTransaction(() => {
            const orphanIds = mediaMaintenanceReads.getOrphanedMediaIds(MediaType.MOVIES);
            expect(orphanIds).toEqual(isProtected ? [101] : [100, 101]);
            mediaMaintenanceMutations.removeMediaByIds(MediaType.MOVIES, orphanIds);
        });

        expect(testDb.db.select({ id: movies.id }).from(movies).all()).toEqual(isProtected ? [{ id: 100 }] : []);
        expect(testDb.db.select().from(dailyMediadle).all()).toHaveLength(1);
    });

    it("returns filenames for stored covers and only nonempty custom covers", () => {
        testDb.db.insert(moviesList).values([
            { userId: 42, mediaId: 100, status: Status.COMPLETED, customCover: "custom.jpg" },
            { userId: 42, mediaId: 101, status: Status.COMPLETED },
        ]).run();

        expect(mediaMaintenanceReads.getCoverFilenames(MediaType.MOVIES)).toEqual(["1.jpg", "2.jpg"]);
        expect(mediaMaintenanceReads.getCustomCoverFilenames(MediaType.MOVIES)).toEqual(["custom.jpg"]);
        expect(mediaMaintenanceReads.getCoverFilenames(MediaType.BOOKS)).toEqual([]);
    });

    it("keeps the title and its details when deletion fails", () => {
        testDb.db.insert(moviesActors).values({ mediaId: 100, name: "Actor" }).run();
        testDb.sqlite.run(`CREATE TRIGGER fail_media_delete AFTER DELETE ON movies
            WHEN OLD.id = 100 BEGIN SELECT RAISE(ABORT, 'deletion failed'); END`);

        expect(() => withTransaction(() => {
            mediaMaintenanceMutations.removeMediaByIds(MediaType.MOVIES, [100]);
        })).toThrow(sqliteError("deletion failed"));

        expect(testDb.db.select().from(movies).where(eq(movies.id, 100)).get()).toBeDefined();
        expect(testDb.db.select().from(moviesActors).all()).toHaveLength(1);
    });

    it("reconciles book curation suggestions when orphan cleanup deletes books", () => {
        testDb.db.insert(schema.books).values([
            { id: 1, apiId: "b1", name: "Dune", pages: 412, imageCover: "1.jpg" },
            { id: 2, apiId: "b2", name: "Dune (Orphan)", pages: 420, imageCover: "default.jpg" },
            { id: 3, apiId: "b3", name: "Dune (FR)", pages: 600, imageCover: "3.jpg" },
            { id: 4, apiId: "b4", name: "Foundation", pages: 244, imageCover: "4.jpg" },
        ]).run();

        // 2-book pending suggestion (1, 2), 3-book pending suggestion with target=2 (2, 1, 3), and dismissed (2, 4)
        adminBookCurationMutations.proposeBookCuration({
            proposals: [
                { kind: "book_merge", targetBookId: 1, sourceBookIds: [2], reason: "Two-book group" },
                { kind: "book_merge", targetBookId: 2, sourceBookIds: [1, 3], reason: "Three-book group" },
                { kind: "book_merge", targetBookId: 4, sourceBookIds: [2], reason: "Dismissed group" },
            ],
        });
        const dismissedId = testDb.db.select({ id: schema.bookCurationSuggestion.id })
            .from(schema.bookCurationSuggestion)
            .where(eq(schema.bookCurationSuggestion.dedupeKey, "book_merge:2,4"))
            .get()!.id;
        adminBookCurationMutations.dismissSuggestion(dismissedId);

        withTransaction(() => mediaMaintenanceMutations.removeMediaByIds(MediaType.BOOKS, [2]));

        const queue = adminBookCurationReads.getBookCurationInbox({ view: "book-merges" });
        expect(queue).toMatchObject({
            kind: "book-merges",
            total: 1,
            pendingBookMergesCount: 1,
            items: [{
                targetBookId: 1,
                reason: "Three-book group",
                books: [{ id: 1 }, { id: 3 }],
            }],
        });

        const stored = testDb.db.select().from(schema.bookCurationSuggestion).all();
        expect(stored).toHaveLength(1);
        expect(stored[0]).toMatchObject({
            kind: "book_merge",
            status: "pending",
            dedupeKey: "book_merge:1,3",
            payload: { targetBookId: 1, sourceBookIds: [3] },
        });
    });
});
