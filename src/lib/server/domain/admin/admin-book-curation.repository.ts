import {MediaType, Status} from "@/lib/utils/enums";
import {paginate} from "@/lib/server/database/pagination";
import {dateFromUTCInput} from "@/lib/utils/formatting/date";
import {getImageFilename} from "@/lib/server/core/images/image-url";
import type {AdminBookCurationSearch} from "@/lib/schemas/admin.schema";
import type {HighlightedMediaSettings} from "@/lib/types/profile-custom.types";
import {getDbClient, withTransaction} from "@/lib/server/database/async-storage";
import type {ImageUrlValidationResult} from "@/lib/server/core/images/image-saver";
import {and, asc, count, desc, eq, exists, inArray, like, or, sql} from "drizzle-orm";
import {CollectionsRepository} from "@/lib/server/domain/collections/collections.repository";
import type {AdminProposeBookCurationInput, AdminUpdateBooksInput} from "@/lib/schemas/tool-schemas";
import {
    formatAuthorMergeDedupeKey,
    formatBookCoverDedupeKey,
    formatBookMergeDedupeKey,
    reconcileBookCurationOnAuthorMerge,
    reconcileBookCurationOnBookRemoval,
} from "@/lib/server/domain/maintenance/book-curation-reconciliation";
import type {
    AdminAuthorMergeResult,
    AdminAuthorMergeSuggestion,
    AdminAuthorVariant,
    AdminBookCoverSuggestion,
    AdminBookCurationCatalogHealth,
    AdminBookCurationEditItem,
    AdminBookMergeItem,
    AdminBookMergePreview,
    AdminBookMergeSuggestion,
} from "@/lib/types/admin.types";
import {
    type AuthorMergeSuggestionPayload,
    type BookCoverSuggestionPayload,
    bookCurationEdit,
    bookCurationReview,
    bookCurationSuggestion,
    type BookMergeSuggestionPayload,
    books,
    booksAuthors,
    booksGenre,
    booksList,
    booksTags,
    collectionItems,
    importItems,
    mediaNotifications,
    profileCustom,
    user,
    userMediaMonthlyActivity,
    userMediaStatsHistory,
    userMediaUpdate,
    whichCameFirstMedia,
} from "@/lib/server/database/schema";


type DbClient = ReturnType<typeof getDbClient>;


export class AdminBookCurationRepository {
    static async getBookCurationInbox({ view, search, ...pagination }: AdminBookCurationSearch) {
        const db = getDbClient();
        const trimmed = search?.trim();
        const numericId = trimmed && /^#?\d+$/.test(trimmed)
            ? Number(trimmed.replace(/^#/, ""))
            : null;

        const titleOrder = sql`${books.name} COLLATE NOCASE`;
        const usersCountExpr = sql<number>`(SELECT COUNT(*) FROM ${booksList} WHERE ${booksList.mediaId} = ${books.id})`;

        const bookSelection = {
            id: books.id,
            name: books.name,
            apiId: books.apiId,
            pages: books.pages,
            language: books.language,
            publishers: books.publishers,
            imageCover: books.imageCover,
            releaseDate: books.releaseDate,
            usersCount: usersCountExpr.as("users_count"),
            authors: sql<string | null>`(
                SELECT group_concat(${booksAuthors.name}, ', ')
                FROM ${booksAuthors}
                WHERE ${booksAuthors.mediaId} = ${books.id}
            )`.as("authors"),
        };

        const countRows = db
            .select({
                total: count(),
                kind: bookCurationSuggestion.kind,
            }).from(bookCurationSuggestion)
            .where(eq(bookCurationSuggestion.status, "pending"))
            .groupBy(bookCurationSuggestion.kind)
            .all();

        let pendingBookMergesCount = 0;
        let pendingAuthorMergesCount = 0;
        let pendingCoversCount = 0;

        for (const row of countRows) {
            if (row.kind === "book_merge") pendingBookMergesCount = row.total;
            else if (row.kind === "author_merge") pendingAuthorMergesCount = row.total;
            else if (row.kind === "book_cover") pendingCoversCount = row.total;
        }

        const bookTotals = db
            .select({
                totalBooks: count(),
                booksWithCovers: sql<number>`COALESCE(SUM(CASE WHEN ${books.imageCover} != 'default.jpg' THEN 1 ELSE 0 END), 0)`,
                booksWithSynopsis: sql<number>`COALESCE(SUM(CASE WHEN ${books.synopsis} IS NOT NULL AND trim(${books.synopsis}) != '' AND trim(${books.synopsis}) != 'No Description Found' THEN 1 ELSE 0 END), 0)`,
            }).from(books)
            .get()!;

        const booksWithGenres = db
            .select({ total: sql<number>`COUNT(DISTINCT ${booksGenre.mediaId})` })
            .from(booksGenre)
            .get()!.total;

        const reviewedBooks = db.select({ total: count() }).from(bookCurationReview).get()!.total;
        const directEditsCount = db.select({ total: count() }).from(bookCurationEdit).get()!.total;

        const catalogHealth: AdminBookCurationCatalogHealth = {
            reviewedBooks,
            booksWithGenres,
            totalBooks: bookTotals.totalBooks,
            booksWithCovers: bookTotals.booksWithCovers,
            booksWithSynopsis: bookTotals.booksWithSynopsis,
        };

        const counts = {
            catalogHealth,
            directEditsCount,
            pendingCoversCount,
            pendingBookMergesCount,
            pendingAuthorMergesCount,
        };

        const loadBooksMap = (bookIds: number[]) => {
            const uniqueIds = [...new Set(bookIds)];

            const rows: AdminBookMergeItem[] = uniqueIds.length > 0
                ? db.select(bookSelection).from(books).where(inArray(books.id, uniqueIds)).all()
                : [];

            return new Map(rows.map(book => [book.id, book]));
        };

        if (view === "book-merges") {
            const rows = db
                .select({
                    id: bookCurationSuggestion.id,
                    reason: bookCurationSuggestion.reason,
                    payload: bookCurationSuggestion.payload,
                    createdAt: bookCurationSuggestion.createdAt,
                }).from(bookCurationSuggestion)
                .where(and(
                    eq(bookCurationSuggestion.kind, "book_merge"),
                    eq(bookCurationSuggestion.status, "pending"),
                )).orderBy(desc(bookCurationSuggestion.id))
                .all();

            const allIds = rows.flatMap(row => {
                const payload = row.payload as BookMergeSuggestionPayload;
                return [payload.targetBookId, ...payload.sourceBookIds];
            });

            const bookById = loadBooksMap(allIds);

            let items: AdminBookMergeSuggestion[] = rows.flatMap(row => {
                const payload = row.payload as BookMergeSuggestionPayload;
                const target = bookById.get(payload.targetBookId);
                if (!target) return [];

                const sources = payload.sourceBookIds
                    .flatMap(id => bookById.get(id) ?? [])
                    .filter(book => book.id !== target.id)
                    .sort((a, b) => b.usersCount - a.usersCount || a.id - b.id);

                if (sources.length === 0) return [];

                return [{
                    id: row.id,
                    reason: row.reason ?? "",
                    createdAt: row.createdAt,
                    books: [target, ...sources],
                    targetBookId: payload.targetBookId,
                }];
            });

            if (trimmed) {
                const searchLower = trimmed.toLowerCase();

                items = items.filter(suggestion =>
                        suggestion.reason.toLowerCase().includes(searchLower)
                        || suggestion.books.some(book =>
                            (numericId !== null && book.id === numericId)
                            || book.name.toLowerCase().includes(searchLower)
                            || (book.authors?.toLowerCase().includes(searchLower) ?? false)
                            || (book.publishers?.toLowerCase().includes(searchLower) ?? false),
                        ),
                );
            }

            return {
                ...counts,
                kind: "book-merges" as const,
                ...await paginate({
                    ...pagination,
                    maxPerPage: 50,
                    defaultPerPage: 5,
                    getTotal: () => items.length,
                    getItems: async ({ limit, offset }) => items.slice(offset, offset + limit),
                }),
            };
        }

        if (view === "author-merges") {
            const rows = db
                .select({
                    id: bookCurationSuggestion.id,
                    reason: bookCurationSuggestion.reason,
                    payload: bookCurationSuggestion.payload,
                    createdAt: bookCurationSuggestion.createdAt,
                }).from(bookCurationSuggestion)
                .where(and(
                    eq(bookCurationSuggestion.kind, "author_merge"),
                    eq(bookCurationSuggestion.status, "pending"),
                )).orderBy(desc(bookCurationSuggestion.id))
                .all();

            const referencedNames = [...new Set(rows.flatMap(row => {
                const payload = row.payload as AuthorMergeSuggestionPayload;
                return [payload.targetName, ...payload.sourceNames];
            }))];

            const authorCounts = new Map<string, number>();
            if (referencedNames.length > 0) {
                const countRows = db
                    .select({
                        name: booksAuthors.name,
                        bookCount: count(booksAuthors.mediaId),
                    }).from(booksAuthors)
                    .where(inArray(booksAuthors.name, referencedNames))
                    .groupBy(booksAuthors.name)
                    .all();

                for (const row of countRows) {
                    authorCounts.set(row.name, row.bookCount);
                }
            }

            let items: AdminAuthorMergeSuggestion[] = rows.flatMap(row => {
                const payload = row.payload as AuthorMergeSuggestionPayload;

                const sources: AdminAuthorVariant[] = payload.sourceNames
                    .map(name => ({ name, bookCount: authorCounts.get(name) ?? 0 }))
                    .filter(source => source.bookCount > 0)
                    .sort((a, b) => b.bookCount - a.bookCount || a.name.localeCompare(b.name));

                if (sources.length === 0) return [];

                return [{
                    sources,
                    id: row.id,
                    reason: row.reason,
                    createdAt: row.createdAt,
                    targetName: payload.targetName,
                    targetBookCount: authorCounts.get(payload.targetName) ?? 0,
                }];
            });

            if (trimmed) {
                const searchLower = trimmed.toLowerCase();

                items = items.filter(suggestion =>
                    (suggestion.reason?.toLowerCase().includes(searchLower) ?? false)
                    || suggestion.targetName.toLowerCase().includes(searchLower)
                    || suggestion.sources.some(source => source.name.toLowerCase().includes(searchLower)),
                );
            }

            const suggestedAuthorNames = new Set(items.flatMap(item => [item.targetName, ...item.sources.map(source => source.name)]));
            const matchingAuthors: AdminAuthorVariant[] = trimmed
                ? db
                    .select({
                        name: booksAuthors.name,
                        bookCount: count(booksAuthors.mediaId),
                    }).from(booksAuthors)
                    .where(like(booksAuthors.name, `%${trimmed}%`))
                    .groupBy(booksAuthors.name)
                    .orderBy(desc(count(booksAuthors.mediaId)), sql`${booksAuthors.name} COLLATE NOCASE`)
                    .all()
                    .filter(author => !suggestedAuthorNames.has(author.name))
                    .slice(0, 20)
                : [];

            return {
                ...counts,
                matchingAuthors,
                kind: "author-merges" as const,
                ...await paginate({
                    ...pagination,
                    maxPerPage: 50,
                    defaultPerPage: 10,
                    getTotal: () => items.length,
                    getItems: async ({ limit, offset }) => items.slice(offset, offset + limit),
                }),
            };
        }

        if (view === "covers") {
            const rows = db
                .select({
                    id: bookCurationSuggestion.id,
                    reason: bookCurationSuggestion.reason,
                    payload: bookCurationSuggestion.payload,
                    createdAt: bookCurationSuggestion.createdAt,
                }).from(bookCurationSuggestion)
                .where(and(
                    eq(bookCurationSuggestion.kind, "book_cover"),
                    eq(bookCurationSuggestion.status, "pending"),
                )).orderBy(desc(bookCurationSuggestion.id))
                .all();

            const bookIds = rows.map(row => (row.payload as BookCoverSuggestionPayload).bookId);
            const bookById = loadBooksMap(bookIds);

            let items: AdminBookCoverSuggestion[] = rows.flatMap(row => {
                const payload = row.payload as BookCoverSuggestionPayload;
                const book = bookById.get(payload.bookId);
                if (!book || getImageFilename(book.imageCover) !== "default.jpg") return [];

                return [{
                    book,
                    id: row.id,
                    reason: row.reason,
                    bookId: payload.bookId,
                    createdAt: row.createdAt,
                    imageUrl: payload.imageUrl,
                    width: payload.width ?? null,
                    height: payload.height ?? null,
                }];
            });

            if (trimmed) {
                const searchLower = trimmed.toLowerCase();
                items = items.filter(suggestion =>
                    (numericId !== null && suggestion.bookId === numericId)
                    || suggestion.book.name.toLowerCase().includes(searchLower)
                    || (suggestion.book.authors?.toLowerCase().includes(searchLower) ?? false)
                    || (suggestion.book.publishers?.toLowerCase().includes(searchLower) ?? false)
                    || (suggestion.reason?.toLowerCase().includes(searchLower) ?? false),
                );
            }

            return {
                ...counts,
                kind: "covers" as const,
                ...await paginate({
                    ...pagination,
                    maxPerPage: 50,
                    defaultPerPage: 12,
                    getTotal: () => items.length,
                    getItems: async ({ limit, offset }) => items.slice(offset, offset + limit),
                }),
            };
        }

        if (view === "edits") {
            const editsWhere = trimmed
                ? or(
                    numericId !== null ? eq(bookCurationEdit.bookId, numericId) : undefined,
                    like(books.name, `%${trimmed}%`),
                    like(books.publishers, `%${trimmed}%`),
                    like(sql`COALESCE(${bookCurationEdit.nextGenres}, '')`, `%${trimmed}%`),
                    exists(db.select({ id: booksAuthors.id })
                        .from(booksAuthors)
                        .where(and(eq(booksAuthors.mediaId, books.id), like(booksAuthors.name, `%${trimmed}%`)))
                    ),
                )
                : undefined;

            return {
                ...counts,
                kind: "edits" as const,
                ...await paginate<AdminBookCurationEditItem>({
                    ...pagination,
                    maxPerPage: 50,
                    defaultPerPage: 15,
                    getTotal: () => db
                        .select({ total: count() })
                        .from(bookCurationEdit)
                        .innerJoin(books, eq(books.id, bookCurationEdit.bookId))
                        .where(editsWhere)
                        .get()!.total,
                    getItems: async ({ limit, offset }) => db
                        .select({
                            id: bookCurationEdit.id,
                            bookId: bookCurationEdit.bookId,
                            createdAt: bookCurationEdit.createdAt,
                            nextGenres: bookCurationEdit.nextGenres,
                            previousGenres: bookCurationEdit.previousGenres,
                            nextSynopsis: bookCurationEdit.nextSynopsis,
                            previousSynopsis: bookCurationEdit.previousSynopsis,
                            synopsisUpdated: bookCurationEdit.synopsisUpdated,
                            book: bookSelection,
                        }).from(bookCurationEdit)
                        .innerJoin(books, eq(books.id, bookCurationEdit.bookId))
                        .where(editsWhere)
                        .orderBy(desc(bookCurationEdit.id))
                        .limit(limit)
                        .offset(offset)
                        .all(),
                }),
            };
        }

        const where = trimmed
            ? or(
                like(books.name, `%${trimmed}%`),
                like(books.apiId, `%${trimmed}%`),
                like(books.publishers, `%${trimmed}%`),
                numericId !== null ? eq(books.id, numericId) : undefined,
                exists(db.select({ id: booksAuthors.id })
                    .from(booksAuthors)
                    .where(and(eq(booksAuthors.mediaId, books.id), like(booksAuthors.name, `%${trimmed}%`)))
                ),
            )
            : undefined;

        return {
            ...counts,
            kind: "catalog" as const,
            ...await paginate({
                ...pagination,
                maxPerPage: 50,
                defaultPerPage: 12,
                getTotal: () => db.select({ total: count() }).from(books).where(where).get()!.total,
                getItems: async ({ limit, offset }) => db
                    .select(bookSelection)
                    .from(books)
                    .where(where)
                    .orderBy(desc(usersCountExpr), asc(titleOrder), asc(books.id))
                    .limit(limit)
                    .offset(offset)
                    .all(),
            }),
        };
    }

    static getPendingCoverSuggestion(suggestionId: number) {
        const row = getDbClient()
            .select({
                id: bookCurationSuggestion.id,
                payload: bookCurationSuggestion.payload,
            }).from(bookCurationSuggestion)
            .where(and(
                eq(bookCurationSuggestion.id, suggestionId),
                eq(bookCurationSuggestion.kind, "book_cover"),
                eq(bookCurationSuggestion.status, "pending"),
            )).get();

        if (!row) return null;
        return {
            id: row.id,
            ...(row.payload as BookCoverSuggestionPayload),
        };
    }

    static dismissSuggestion(suggestionId: number) {
        return !!getDbClient()
            .update(bookCurationSuggestion)
            .set({ status: "dismissed", reviewedAt: sql`datetime('now')` })
            .where(and(
                eq(bookCurationSuggestion.id, suggestionId),
                eq(bookCurationSuggestion.status, "pending"),
            )).returning({ id: bookCurationSuggestion.id })
            .get();
    }

    static updateBooksMetadata(input: AdminUpdateBooksInput) {
        return withTransaction((db) => {
            if (input.resetReviewed) {
                const clearedCount = db.delete(bookCurationReview)
                    .returning({ bookId: bookCurationReview.bookId })
                    .all()
                    .length;

                return {
                    skipped: [],
                    updatedCount: 0,
                    reviewedCount: 0,
                    resetClearedCount: clearedCount,
                };
            }

            const updates = input.updates ?? [];
            const requestedIds = new Set<number>(input.markReviewedBookIds ?? []);

            for (const item of updates) {
                requestedIds.add(item.bookId);
            }

            const existingRows = requestedIds.size > 0
                ? db.select({ id: books.id, synopsis: books.synopsis }).from(books).where(inArray(books.id, [...requestedIds])).all()
                : [];

            const existingIds = new Set(existingRows.map(row => row.id));
            const synopsisByBookId = new Map(existingRows.map(row => [row.id, row.synopsis]));

            const updateBookIds = [...new Set(updates.filter(item => existingIds.has(item.bookId)).map(item => item.bookId))];
            const genresByBookId = new Map<number, string[]>();

            if (updateBookIds.length > 0) {
                const genreRows = db
                    .select({ mediaId: booksGenre.mediaId, name: booksGenre.name })
                    .from(booksGenre)
                    .where(inArray(booksGenre.mediaId, updateBookIds))
                    .orderBy(asc(booksGenre.name))
                    .all();

                for (const row of genreRows) {
                    const list = genresByBookId.get(row.mediaId) ?? [];
                    list.push(row.name);
                    genresByBookId.set(row.mediaId, list);
                }
            }

            let updatedCount = 0;
            const skipped: { bookId: number; reason: "book_not_found" }[] = [];
            const reviewedBookIds = new Set<number>((input.markReviewedBookIds ?? []).filter(id => existingIds.has(id)));

            for (const item of updates) {
                if (!existingIds.has(item.bookId)) {
                    skipped.push({ bookId: item.bookId, reason: "book_not_found" });
                    continue;
                }

                let synopsisUpdated = false;
                let nextSynopsis: string | null = null;
                let previousSynopsis: string | null = null;

                if (item.synopsis !== undefined) {
                    previousSynopsis = synopsisByBookId.get(item.bookId) || null;
                    nextSynopsis = item.synopsis || null;
                    synopsisUpdated = previousSynopsis !== nextSynopsis;

                    if (synopsisUpdated || synopsisByBookId.get(item.bookId) !== nextSynopsis) {
                        db.update(books)
                            .set({ synopsis: nextSynopsis })
                            .where(eq(books.id, item.bookId))
                            .run();
                        synopsisByBookId.set(item.bookId, nextSynopsis);
                    }
                }

                let genresUpdated = false;
                let nextGenres: string[] | null = null;
                let previousGenres: string[] | null = null;

                if (item.genres !== undefined) {
                    const prev = genresByBookId.get(item.bookId) ?? [];
                    const uniqueGenres = [...new Set(item.genres)];

                    const prevSorted = [...prev].sort();
                    const nextSorted = [...uniqueGenres].sort();

                    genresUpdated = prevSorted.length !== nextSorted.length
                        || prevSorted.some((genre, idx) => genre !== nextSorted[idx]);

                    if (genresUpdated) {
                        previousGenres = prev;
                        nextGenres = uniqueGenres;

                        db.delete(booksGenre).where(eq(booksGenre.mediaId, item.bookId)).run();
                        if (uniqueGenres.length > 0) {
                            db.insert(booksGenre)
                                .values(uniqueGenres.map(name => ({ mediaId: item.bookId, name })))
                                .onConflictDoNothing()
                                .run();
                        }
                        genresByBookId.set(item.bookId, uniqueGenres);
                    }
                }

                if (synopsisUpdated || genresUpdated) {
                    db.insert(bookCurationEdit)
                        .values({
                            nextGenres,
                            previousGenres,
                            synopsisUpdated,
                            bookId: item.bookId,
                            nextSynopsis: synopsisUpdated ? nextSynopsis : null,
                            previousSynopsis: synopsisUpdated ? previousSynopsis : null,
                        }).run();
                }

                updatedCount += 1;
            }

            upsertReviewedBooks(db, reviewedBookIds);

            return {
                skipped,
                updatedCount,
                reviewedCount: reviewedBookIds.size,
            };
        });
    }

    static proposeBookCuration(input: AdminProposeBookCurationInput, coverValidationByIndex = new Map<number, ImageUrlValidationResult>()) {
        return withTransaction((db) => {
            const referencedBookIds = new Set<number>(input.markReviewedBookIds ?? []);
            const referencedAuthorSources = new Set<string>();

            for (const proposal of input.proposals) {
                if (proposal.kind === "book_merge") {
                    referencedBookIds.add(proposal.targetBookId);
                    for (const id of proposal.sourceBookIds) referencedBookIds.add(id);
                }
                else if (proposal.kind === "book_cover") {
                    referencedBookIds.add(proposal.bookId);
                }
                else if (proposal.kind === "author_merge") {
                    for (const name of proposal.sourceNames) referencedAuthorSources.add(name);
                }
            }

            const existingBooks = referencedBookIds.size > 0
                ? db.select({ id: books.id, imageCover: books.imageCover })
                    .from(books)
                    .where(inArray(books.id, [...referencedBookIds]))
                    .all()
                : [];

            const bookCoverById = new Map(existingBooks.map(book => [book.id, getImageFilename(book.imageCover)]));

            const existingAuthorNames = new Set(
                referencedAuthorSources.size > 0
                    ? db.selectDistinct({ name: booksAuthors.name })
                        .from(booksAuthors)
                        .where(inArray(booksAuthors.name, [...referencedAuthorSources]))
                        .all()
                        .map(row => row.name)
                    : [],
            );

            const normalizedProposals = input.proposals.map(proposal => {
                if (proposal.kind === "author_merge") {
                    const validSources = proposal.sourceNames.filter(name => existingAuthorNames.has(name));

                    return {
                        proposal,
                        validSources,
                        dedupeKey: validSources.length > 0 ? formatAuthorMergeDedupeKey(proposal.targetName, validSources) : null,
                    };
                }

                if (proposal.kind === "book_merge") {
                    return {
                        proposal,
                        validSources: [] as string[],
                        dedupeKey: formatBookMergeDedupeKey([proposal.targetBookId, ...proposal.sourceBookIds]),
                    };
                }

                return {
                    proposal,
                    validSources: [] as string[],
                    dedupeKey: formatBookCoverDedupeKey(proposal.bookId, proposal.imageUrl),
                };
            });

            const candidateKeys = [...new Set(normalizedProposals.flatMap(item => item.dedupeKey ? [item.dedupeKey] : []))];

            const existingByKey = new Map(
                candidateKeys.length > 0
                    ? db.select({
                        id: bookCurationSuggestion.id,
                        status: bookCurationSuggestion.status,
                        dedupeKey: bookCurationSuggestion.dedupeKey,
                    }).from(bookCurationSuggestion)
                        .where(inArray(bookCurationSuggestion.dedupeKey, candidateKeys))
                        .all()
                        .map(row => [row.dedupeKey, row])
                    : [],
            );

            const pendingCoverBookIds = new Set<number>(
                db.select({ payload: bookCurationSuggestion.payload })
                    .from(bookCurationSuggestion)
                    .where(and(
                        eq(bookCurationSuggestion.kind, "book_cover"),
                        eq(bookCurationSuggestion.status, "pending"),
                    )).all()
                    .map(row => (row.payload as BookCoverSuggestionPayload).bookId),
            );

            const seenKeys = new Set<string>();
            const created: { id: number; kind: AdminProposeBookCurationInput["proposals"][number]["kind"] }[] = [];

            const skipped: {
                index: number;
                width?: number;
                height?: number;
                kind: AdminProposeBookCurationInput["proposals"][number]["kind"];
                reason: "book_not_found" | "author_not_found" | "cover_already_set" | "invalid_cover_url" | "placeholder_cover" | "cover_too_small" | "already_pending" | "already_dismissed";
            }[] = [];

            const reviewedBookIds = new Set<number>(
                (input.markReviewedBookIds ?? []).filter(id => bookCoverById.has(id)),
            );

            normalizedProposals.forEach(({ proposal, validSources, dedupeKey }, index) => {
                const coverValidation = proposal.kind === "book_cover"
                    ? coverValidationByIndex.get(index)
                    : undefined;

                if (proposal.kind === "book_merge") {
                    const memberIds = [proposal.targetBookId, ...proposal.sourceBookIds];
                    if (memberIds.some(id => !bookCoverById.has(id))) {
                        skipped.push({ index, kind: proposal.kind, reason: "book_not_found" });
                        return;
                    }
                }
                else if (proposal.kind === "author_merge") {
                    if (validSources.length === 0) {
                        skipped.push({ index, kind: proposal.kind, reason: "author_not_found" });
                        return;
                    }
                }
                else if (proposal.kind === "book_cover") {
                    const currentCover = bookCoverById.get(proposal.bookId);

                    if (!currentCover) {
                        skipped.push({ index, kind: proposal.kind, reason: "book_not_found" });
                        return;
                    }

                    if (currentCover !== "default.jpg") {
                        skipped.push({ index, kind: proposal.kind, reason: "cover_already_set" });
                        return;
                    }

                    if (coverValidation && !coverValidation.ok) {
                        skipped.push({
                            index,
                            kind: proposal.kind,
                            reason: coverValidation.reason,
                            ...(coverValidation.reason === "cover_too_small"
                                ? { width: coverValidation.width, height: coverValidation.height }
                                : {}),
                        });
                        return;
                    }
                }

                if (!dedupeKey) return;

                const existing = existingByKey.get(dedupeKey);
                if (existing) {
                    skipped.push({
                        index,
                        kind: proposal.kind,
                        reason: existing.status === "dismissed" ? "already_dismissed" : "already_pending",
                    });
                    return;
                }

                if (proposal.kind === "book_cover" && pendingCoverBookIds.has(proposal.bookId)) {
                    skipped.push({ index, kind: proposal.kind, reason: "already_pending" });
                    return;
                }

                if (seenKeys.has(dedupeKey)) {
                    skipped.push({ index, kind: proposal.kind, reason: "already_pending" });
                    return;
                }

                seenKeys.add(dedupeKey);
                if (proposal.kind === "book_cover") {
                    pendingCoverBookIds.add(proposal.bookId);
                }

                const payload = proposal.kind === "book_merge"
                    ? { targetBookId: proposal.targetBookId, sourceBookIds: [...proposal.sourceBookIds].sort((a, b) => a - b) }
                    : proposal.kind === "author_merge"
                        ? { targetName: proposal.targetName, sourceNames: validSources }
                        : {
                            bookId: proposal.bookId,
                            imageUrl: proposal.imageUrl,
                            ...(coverValidation?.ok ? { width: coverValidation.width, height: coverValidation.height } : {}),
                        };

                const [inserted] = db
                    .insert(bookCurationSuggestion)
                    .values({
                        payload,
                        dedupeKey,
                        status: "pending",
                        kind: proposal.kind,
                        reason: proposal.reason ?? null,
                    }).returning({ id: bookCurationSuggestion.id })
                    .all();

                created.push({ id: inserted.id, kind: proposal.kind });
            });

            upsertReviewedBooks(db, reviewedBookIds);

            return {
                created,
                skipped,
                createdCount: created.length,
                reviewedCount: reviewedBookIds.size,
            };
        });
    }

    static mergeAuthors(targetName: string, sourceNames: string[]): AdminAuthorMergeResult {
        const canonicalName = targetName.trim();
        const uniqueSources = [...new Set(sourceNames.filter(name => name.length > 0 && name !== canonicalName))];

        if (!canonicalName || uniqueSources.length === 0) {
            return { targetName: canonicalName, mergedAuthorCount: 0, updatedBooksCount: 0 };
        }

        return withTransaction((db) => {
            const matchedRows = db
                .select({ mediaId: booksAuthors.mediaId, name: booksAuthors.name })
                .from(booksAuthors)
                .where(inArray(booksAuthors.name, uniqueSources))
                .all();

            if (matchedRows.length === 0) {
                return { targetName: canonicalName, mergedAuthorCount: 0, updatedBooksCount: 0 };
            }

            const affectedBookIds = [...new Set(matchedRows.map(row => row.mediaId))];
            const matchedSources = [...new Set(matchedRows.map(row => row.name))];

            db.insert(booksAuthors)
                .values(affectedBookIds.map(mediaId => ({ mediaId, name: canonicalName })))
                .onConflictDoNothing()
                .run();

            db.delete(booksAuthors)
                .where(inArray(booksAuthors.name, matchedSources))
                .run();

            reconcileBookCurationOnAuthorMerge(canonicalName, matchedSources);

            return {
                targetName: canonicalName,
                mergedAuthorCount: matchedSources.length,
                updatedBooksCount: affectedBookIds.length,
            };
        });
    }

    static findBooksByIds(bookIds: number[]) {
        if (bookIds.length === 0) return [];

        return getDbClient()
            .select({ id: books.id, name: books.name })
            .from(books)
            .where(inArray(books.id, bookIds))
            .all();
    }

    static getBookMergePreview(targetBookId: number, sourceBookIds: number[]): AdminBookMergePreview {
        const db = getDbClient();

        const targetUserRows = db
            .select({ userId: booksList.userId })
            .from(booksList)
            .where(eq(booksList.mediaId, targetBookId))
            .all();

        const seenUserIds = new Set(targetUserRows.map(row => row.userId));

        const sourceListRows = db
            .select({ userId: booksList.userId, username: user.name })
            .from(booksList)
            .innerJoin(user, eq(user.id, booksList.userId))
            .where(inArray(booksList.mediaId, sourceBookIds))
            .orderBy(asc(user.name))
            .all();

        let movedListEntries = 0;
        const overlappingById = new Map<number, string>();

        for (const row of sourceListRows) {
            if (seenUserIds.has(row.userId)) {
                overlappingById.set(row.userId, row.username);
            }
            else {
                seenUserIds.add(row.userId);
                movedListEntries += 1;
            }
        }

        const movedCollectionItems = db
            .select({ total: count() })
            .from(collectionItems)
            .where(and(
                eq(collectionItems.mediaType, MediaType.BOOKS),
                inArray(collectionItems.mediaId, sourceBookIds),
            )).get()!.total;

        const targetActivityKeys = new Set(
            db.select({
                userId: userMediaMonthlyActivity.userId,
                monthBucket: userMediaMonthlyActivity.monthBucket,
            }).from(userMediaMonthlyActivity)
                .where(and(
                    eq(userMediaMonthlyActivity.mediaType, MediaType.BOOKS),
                    eq(userMediaMonthlyActivity.mediaId, targetBookId),
                ))
                .all()
                .map(row => `${row.userId}:${row.monthBucket}`),
        );

        const sourceActivityRows = db
            .select({
                userId: userMediaMonthlyActivity.userId,
                monthBucket: userMediaMonthlyActivity.monthBucket,
            }).from(userMediaMonthlyActivity)
            .where(and(
                eq(userMediaMonthlyActivity.mediaType, MediaType.BOOKS),
                inArray(userMediaMonthlyActivity.mediaId, sourceBookIds),
            )).all();

        let movedActivities = 0;
        let mergedActivities = 0;

        for (const row of sourceActivityRows) {
            const key = `${row.userId}:${row.monthBucket}`;
            if (targetActivityKeys.has(key)) {
                mergedActivities += 1;
            }
            else {
                targetActivityKeys.add(key);
                movedActivities += 1;
            }
        }

        return {
            movedActivities,
            mergedActivities,
            movedListEntries,
            movedCollectionItems,
            overlappingUsers: [...overlappingById.entries()].map(([id, name]) => ({ id, name })),
        };
    }

    static mergeBooks(targetBookId: number, sourceBookIds: number[]) {
        const db = getDbClient();
        const sourceIdSet = new Set(sourceBookIds);
        const allBookIds = [targetBookId, ...sourceBookIds];

        // Re-point 'books_list' rows while keeping each user's edition snapshot intact.
        // If a user has multiple entries across the target and duplicates, keep the richest / most recently updated entry.
        const bookCoverFilenames = new Map(
            db.select({ id: books.id, imageCover: books.imageCover })
                .from(books)
                .where(inArray(books.id, allBookIds))
                .all()
                .map(book => [book.id, getImageFilename(book.imageCover)]),
        );

        const targetCoverFilename = bookCoverFilenames.get(targetBookId) ?? "default.jpg";

        const allListRows = db
            .select({
                id: booksList.id,
                total: booksList.total,
                userId: booksList.userId,
                status: booksList.status,
                rating: booksList.rating,
                comment: booksList.comment,
                mediaId: booksList.mediaId,
                addedAt: booksList.addedAt,
                favorite: booksList.favorite,
                actualPage: booksList.actualPage,
                customCover: booksList.customCover,
                lastUpdated: booksList.lastUpdated,
            }).from(booksList)
            .where(inArray(booksList.mediaId, allBookIds))
            .all();

        const rowsByUser = new Map<number, typeof allListRows>();
        for (const row of allListRows) {
            const group = rowsByUser.get(row.userId) ?? [];
            group.push(row);
            rowsByUser.set(row.userId, group);
        }

        const scoreListRow = (row: (typeof allListRows)[number]) => {
            const nonPlanned = row.status !== Status.PLANNED ? 1 : 0;

            const richness = (row.status === Status.COMPLETED ? 2 : 0)
                + (row.rating !== null ? 2 : 0)
                + (row.comment?.trim() ? 2 : 0)
                + (row.favorite ? 1 : 0)
                + (row.total > 0 || (row.actualPage ?? 0) > 0 ? 1 : 0);

            const updatedMs = dateFromUTCInput(row.lastUpdated ?? row.addedAt ?? "").getTime();

            return {
                richness,
                nonPlanned,
                id: row.id,
                total: row.total,
                isTarget: row.mediaId === targetBookId ? 1 : 0,
                updatedMs: Number.isFinite(updatedMs) ? updatedMs : 0,
            };
        };

        let movedListEntries = 0;
        let duplicateListEntriesRemoved = 0;
        const recomputeStatsUserIds = new Set<number>();

        for (const [userId, userRows] of rowsByUser) {
            userRows.sort((a, b) => {
                const sa = scoreListRow(a);
                const sb = scoreListRow(b);
                return (sb.nonPlanned - sa.nonPlanned)
                    || (sb.richness - sa.richness)
                    || (sb.total - sa.total)
                    || (sb.updatedMs - sa.updatedMs)
                    || (sb.isTarget - sa.isTarget)
                    || (sb.id - sa.id);
            });

            const [winner, ...losers] = userRows;

            if (losers.length > 0) {
                const loserIds = losers.map(row => row.id);
                const loserTags = db
                    .select({ tagId: booksTags.tagId })
                    .from(booksTags)
                    .where(inArray(booksTags.listId, loserIds))
                    .all();

                if (loserTags.length > 0) {
                    db.insert(booksTags)
                        .values(loserTags.map(row => ({ listId: winner.id, tagId: row.tagId })))
                        .onConflictDoNothing()
                        .run();
                }

                db.delete(booksList)
                    .where(inArray(booksList.id, loserIds))
                    .run();

                duplicateListEntriesRemoved += losers.length;
                recomputeStatsUserIds.add(userId);
            }

            if (winner.mediaId !== targetBookId) {
                const sourceCoverFilename = bookCoverFilenames.get(winner.mediaId) ?? "default.jpg";

                const preservedCustomCover = winner.customCover === null
                && sourceCoverFilename !== "default.jpg"
                && sourceCoverFilename !== targetCoverFilename ? sourceCoverFilename : undefined;

                db.update(booksList)
                    .set({
                        mediaId: targetBookId,
                        ...(preservedCustomCover ? { customCover: preservedCustomCover } : {}),
                    }).where(eq(booksList.id, winner.id))
                    .run();

                if (losers.every(row => row.mediaId !== targetBookId)) {
                    movedListEntries += 1;
                }
            }
        }

        // Merge monthly activity buckets:
        // - Same visibility (both visible or both hidden): sum counters and keep latest timestamp.
        // - Mixed visibility (one visible, one hidden): keep only the visible entry's counters so hidden activity never leaks into recaps.
        const sourceActivities = db
            .select()
            .from(userMediaMonthlyActivity)
            .where(and(
                eq(userMediaMonthlyActivity.mediaType, MediaType.BOOKS),
                inArray(userMediaMonthlyActivity.mediaId, sourceBookIds),
            )).all();

        for (const activity of sourceActivities) {
            const { id: activityId, ...rest } = activity;
            const existingTarget = db
                .select()
                .from(userMediaMonthlyActivity)
                .where(and(
                    eq(userMediaMonthlyActivity.userId, activity.userId),
                    eq(userMediaMonthlyActivity.mediaId, targetBookId),
                    eq(userMediaMonthlyActivity.mediaType, MediaType.BOOKS),
                    eq(userMediaMonthlyActivity.monthBucket, activity.monthBucket),
                )).get();

            if (!existingTarget) {
                db.insert(userMediaMonthlyActivity)
                    .values({ ...rest, mediaId: targetBookId })
                    .run();
            }
            else if (existingTarget.hidden === activity.hidden) {
                db.update(userMediaMonthlyActivity)
                    .set({
                        redoGained: existingTarget.redoGained + activity.redoGained,
                        progressGained: existingTarget.progressGained + activity.progressGained,
                        hadCompletion: existingTarget.hadCompletion || activity.hadCompletion,
                        lastActivityAt: existingTarget.lastActivityAt > activity.lastActivityAt
                            ? existingTarget.lastActivityAt
                            : activity.lastActivityAt,
                    }).where(eq(userMediaMonthlyActivity.id, existingTarget.id))
                    .run();
            }
            else if (existingTarget.hidden && !activity.hidden) {
                db.update(userMediaMonthlyActivity)
                    .set({
                        hidden: false,
                        redoGained: activity.redoGained,
                        hadCompletion: activity.hadCompletion,
                        progressGained: activity.progressGained,
                        lastActivityAt: activity.lastActivityAt,
                    }).where(eq(userMediaMonthlyActivity.id, existingTarget.id))
                    .run();
            }

            db.delete(userMediaMonthlyActivity)
                .where(eq(userMediaMonthlyActivity.id, activityId))
                .run();
        }

        // Re-point collections while avoiding (collection_id, media_type, media_id) collisions and compacting order_index
        const sourceCollectionRows = db
            .select({
                id: collectionItems.id,
                mediaId: collectionItems.mediaId,
                collectionId: collectionItems.collectionId,
            }).from(collectionItems)
            .where(and(
                eq(collectionItems.mediaType, MediaType.BOOKS),
                inArray(collectionItems.mediaId, sourceBookIds),
            )).orderBy(asc(collectionItems.collectionId), asc(collectionItems.orderIndex))
            .all();

        if (sourceCollectionRows.length > 0) {
            const touchedCollectionIds = [...new Set(sourceCollectionRows.map(row => row.collectionId))];
            const collectionsWithTarget = new Set(
                db.select({ collectionId: collectionItems.collectionId })
                    .from(collectionItems)
                    .where(and(
                        eq(collectionItems.mediaType, MediaType.BOOKS),
                        eq(collectionItems.mediaId, targetBookId),
                        inArray(collectionItems.collectionId, touchedCollectionIds),
                    )).all()
                    .map(row => row.collectionId),
            );

            for (const row of sourceCollectionRows) {
                if (!collectionsWithTarget.has(row.collectionId)) {
                    db.update(collectionItems)
                        .set({ mediaId: targetBookId })
                        .where(eq(collectionItems.id, row.id))
                        .run();
                    collectionsWithTarget.add(row.collectionId);
                }
                else {
                    CollectionsRepository.deleteCollectionItem(row.collectionId, row.mediaId, MediaType.BOOKS);
                }
            }
        }

        // Re-point update history, stats history, notifications, and import item references
        db.update(userMediaUpdate)
            .set({ mediaId: targetBookId })
            .where(and(
                eq(userMediaUpdate.mediaType, MediaType.BOOKS),
                inArray(userMediaUpdate.mediaId, sourceBookIds),
            )).run();

        db.update(userMediaStatsHistory)
            .set({ mediaId: targetBookId })
            .where(and(
                eq(userMediaStatsHistory.mediaType, MediaType.BOOKS),
                inArray(userMediaStatsHistory.mediaId, sourceBookIds),
            )).run();

        db.update(mediaNotifications)
            .set({ mediaId: targetBookId })
            .where(and(
                eq(mediaNotifications.mediaType, MediaType.BOOKS),
                inArray(mediaNotifications.mediaId, sourceBookIds),
            )).run();

        db.update(importItems)
            .set({ matchedMediaId: targetBookId })
            .where(and(
                eq(importItems.mediaType, MediaType.BOOKS),
                inArray(importItems.matchedMediaId, sourceBookIds),
            )).run();

        // Re-point profile highlighted media JSON references and deduplicate
        const highlightedRows = db
            .select({ id: profileCustom.id, value: profileCustom.value })
            .from(profileCustom)
            .where(eq(profileCustom.key, "highlightedMedia"))
            .all();

        for (const row of highlightedRows) {
            const settings = row.value as HighlightedMediaSettings | null;
            if (!settings) continue;

            let changed = false;
            const rewriteItems = (items: { mediaId: number; mediaType: MediaType }[] | undefined) => {
                if (!items) return items;
                const seen = new Set<string>();
                const next: { mediaId: number; mediaType: MediaType }[] = [];

                for (const item of items) {
                    const remapped = item.mediaType === MediaType.BOOKS && sourceIdSet.has(item.mediaId)
                        ? { ...item, mediaId: targetBookId }
                        : item;

                    if (remapped.mediaId !== item.mediaId) changed = true;

                    const key = `${remapped.mediaType}:${remapped.mediaId}`;
                    if (seen.has(key)) {
                        changed = true;
                        continue;
                    }
                    seen.add(key);
                    next.push(remapped);
                }

                return next;
            };

            const nextSettings: HighlightedMediaSettings = {
                ...settings,
                overview: settings.overview
                    ? { ...settings.overview, items: rewriteItems(settings.overview.items) ?? [] }
                    : settings.overview,
                [MediaType.BOOKS]: settings[MediaType.BOOKS]
                    ? { ...settings[MediaType.BOOKS], items: rewriteItems(settings[MediaType.BOOKS].items) ?? [] }
                    : settings[MediaType.BOOKS],
            };

            if (changed) {
                db.update(profileCustom)
                    .set({ value: nextSettings, updatedAt: sql`datetime('now')` })
                    .where(eq(profileCustom.id, row.id))
                    .run();
            }
        }

        // Remove stale WCF catalog entries, resolved curation suggestions, and source books (cascades authors, genres, review markers)
        db.delete(whichCameFirstMedia)
            .where(and(
                eq(whichCameFirstMedia.mediaType, MediaType.BOOKS),
                inArray(whichCameFirstMedia.mediaId, sourceBookIds),
            )).run();

        reconcileBookCurationOnBookRemoval(sourceBookIds, targetBookId);

        db.delete(books)
            .where(inArray(books.id, sourceBookIds))
            .run();

        return {
            targetBookId,
            movedListEntries,
            duplicateListEntriesRemoved,
            mergedBookCount: sourceBookIds.length,
            recomputeStatsUserIds: [...recomputeStatsUserIds],
        };
    }
}


const upsertReviewedBooks = (db: DbClient, bookIds: Iterable<number>) => {
    const values = [...bookIds].map(bookId => ({ bookId }));
    if (values.length === 0) return;

    db.insert(bookCurationReview)
        .values(values)
        .onConflictDoUpdate({
            target: bookCurationReview.bookId,
            set: { reviewedAt: sql`CURRENT_TIMESTAMP` },
        }).run();
};
