import {MediaType, Status} from "@/lib/utils/enums";
import {paginate} from "@/lib/server/database/pagination";
import {dateFromUTCInput} from "@/lib/utils/formatting/date";
import {levenshteinDistance} from "@/lib/utils/levenshtein";
import {getImageFilename} from "@/lib/server/core/images/image-url";
import type {AdminBookMergeSearch} from "@/lib/schemas/admin.schema";
import type {HighlightedMediaSettings} from "@/lib/types/profile-custom.types";
import {getDbClient, withTransaction} from "@/lib/server/database/async-storage";
import {mediaRelationArray} from "@/lib/server/domain/media/base/media-relations.queries";
import {CollectionsRepository} from "@/lib/server/domain/collections/collections.repository";
import {and, asc, count, desc, eq, exists, gt, inArray, isNull, like, or, sql} from "drizzle-orm";
import type {
    AdminAuthorMergeResult,
    AdminAuthorVariant,
    AdminBookMergeItem,
    AdminBookMergePreview,
    AdminBookMergeReviewProgress,
    AdminBookMergeSuggestion,
    AdminDuplicateAuthorGroup,
} from "@/lib/types/admin.types";
import type {AdminBooksForGroupingInput, AdminListBookMergeSuggestionsInput, AdminMarkBooksReviewedInput, AdminProposeBookMergesInput} from "@/lib/schemas/tool-schemas";
import {
    formatBookMergeGroupKey,
    getBookMergeSuggestionBookIdsMap,
    reconcileBookMergeSuggestionsOnBookRemoval,
} from "@/lib/server/domain/maintenance/book-merge-reconciliation";
import {
    bookMergeReview,
    bookMergeSuggestion,
    bookMergeSuggestionBook,
    books,
    booksAuthors,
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
type AuthorReviewGroup = { name: string; bookIds: Set<number>; unreviewedIds: Set<number> };


export class AdminBookMergeRepository {
    static async getBooksForAdminMerge({ view, search, ...pagination }: AdminBookMergeSearch) {
        const db = getDbClient();
        const trimmed = search?.trim();

        const titleOrder = sql`${books.name} COLLATE NOCASE`;
        const usersCountExpr = sql<number>`(SELECT COUNT(*) FROM ${booksList} WHERE ${booksList.mediaId} = ${books.id})`;

        const selection = {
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

        const pendingSuggestionsCount = db
            .select({ total: count() })
            .from(bookMergeSuggestion)
            .where(eq(bookMergeSuggestion.status, "pending"))
            .get()!.total;

        const authorLinkRows = db
            .select({
                name: booksAuthors.name,
                mediaId: booksAuthors.mediaId,
            })
            .from(booksAuthors)
            .all();

        const bookIdsByAuthor = new Map<string, Set<number>>();
        for (const row of authorLinkRows) {
            let ids = bookIdsByAuthor.get(row.name);
            if (!ids) {
                ids = new Set<number>();
                bookIdsByAuthor.set(row.name, ids);
            }
            ids.add(row.mediaId);
        }

        const duplicateAuthorGroups = groupDuplicateAuthors(bookIdsByAuthor);
        const duplicateAuthorsCount = duplicateAuthorGroups.length;

        if (view === "suggestions") {
            const confidenceOrder = sql<number>`CASE ${bookMergeSuggestion.confidence} WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END`;
            const suggestionSelection = {
                id: bookMergeSuggestion.id,
                reason: bookMergeSuggestion.reason,
                createdAt: bookMergeSuggestion.createdAt,
                confidence: bookMergeSuggestion.confidence,
                targetBookId: bookMergeSuggestion.targetBookId,
            };

            const hydrateSuggestions = (rows: {
                id: number;
                reason: string;
                createdAt: string;
                targetBookId: number;
                confidence: AdminBookMergeSuggestion["confidence"];
            }[]): AdminBookMergeSuggestion[] => {
                if (rows.length === 0) return [];

                const bookIdsBySuggestion = getBookMergeSuggestionBookIdsMap(db, rows.map(row => row.id));
                const bookIds = [...new Set([...bookIdsBySuggestion.values()].flat())];
                const bookRows = bookIds.length > 0
                    ? db.select(selection).from(books).where(inArray(books.id, bookIds)).all()
                    : [];
                const bookById = new Map(bookRows.map(book => [book.id, book]));

                return rows.flatMap(row => {
                    const groupBooks = (bookIdsBySuggestion.get(row.id) ?? []).flatMap(id => bookById.get(id) ?? []);
                    const target = groupBooks.find(book => book.id === row.targetBookId);
                    if (!target || groupBooks.length < 2) return [];

                    const orderedBooks = [
                        target,
                        ...groupBooks
                            .filter(book => book.id !== row.targetBookId)
                            .sort((a, b) => b.usersCount - a.usersCount || a.id - b.id),
                    ];

                    return [{
                        id: row.id,
                        reason: row.reason,
                        books: orderedBooks,
                        createdAt: row.createdAt,
                        confidence: row.confidence,
                        targetBookId: row.targetBookId,
                    }];
                });
            };

            const reviewProgress = AdminBookMergeRepository.getBookMergeReviewProgress();

            if (!trimmed) {
                return {
                    reviewProgress,
                    duplicateAuthorsCount,
                    pendingSuggestionsCount,
                    kind: "suggestions" as const,
                    ...await paginate({
                        ...pagination,
                        maxPerPage: 50,
                        defaultPerPage: 5,
                        getTotal: () => pendingSuggestionsCount,
                        getItems: async ({ limit, offset }) => {
                            const pageRows = db
                                .select(suggestionSelection)
                                .from(bookMergeSuggestion)
                                .where(eq(bookMergeSuggestion.status, "pending"))
                                .orderBy(asc(confidenceOrder), desc(bookMergeSuggestion.id))
                                .limit(limit)
                                .offset(offset)
                                .all();

                            return hydrateSuggestions(pageRows);
                        },
                    }),
                };
            }

            const pendingRows = db
                .select(suggestionSelection)
                .from(bookMergeSuggestion)
                .where(eq(bookMergeSuggestion.status, "pending"))
                .orderBy(asc(confidenceOrder), desc(bookMergeSuggestion.id))
                .all();

            const numericId = /^#?\d+$/.test(trimmed) ? Number(trimmed.replace(/^#/, "")) : null;
            const searchLower = trimmed.toLowerCase();

            const filtered = hydrateSuggestions(pendingRows).filter(suggestion =>
                    suggestion.reason.toLowerCase().includes(searchLower)
                    || suggestion.books.some(book =>
                        (numericId !== null && book.id === numericId)
                        || book.name.toLowerCase().includes(searchLower)
                        || (book.authors?.toLowerCase().includes(searchLower) ?? false)
                        || (book.publishers?.toLowerCase().includes(searchLower) ?? false),
                    ),
            );

            return {
                reviewProgress,
                duplicateAuthorsCount,
                pendingSuggestionsCount,
                kind: "suggestions" as const,
                ...await paginate({
                    ...pagination,
                    maxPerPage: 50,
                    defaultPerPage: 5,
                    getTotal: () => filtered.length,
                    getItems: async ({ limit, offset }) => filtered.slice(offset, offset + limit),
                }),
            };
        }

        if (view === "authors") {
            const searchKey = trimmed ? normalizeBookMatch(trimmed) : "";
            const searchLower = trimmed?.toLowerCase() ?? "";

            const matchesAuthor = (name: string) =>
                !trimmed
                || name.toLowerCase().includes(searchLower)
                || (!!searchKey && normalizeBookMatch(name).includes(searchKey));

            const filteredGroups = trimmed
                ? duplicateAuthorGroups.filter(group => group.variants.some(variant => matchesAuthor(variant.name)))
                : duplicateAuthorGroups;

            const groupedNames = new Set(filteredGroups.flatMap(group => group.variants.map(variant => variant.name)));
            const matchingAuthors: AdminAuthorVariant[] = trimmed
                ? [...bookIdsByAuthor.entries()]
                    .filter(([name]) => !groupedNames.has(name) && matchesAuthor(name))
                    .map(([name, ids]) => ({ name, bookCount: ids.size }))
                    .sort((a, b) => b.bookCount - a.bookCount || a.name.localeCompare(b.name))
                    .slice(0, 20)
                : [];

            return {
                matchingAuthors,
                duplicateAuthorsCount,
                pendingSuggestionsCount,
                kind: "authors" as const,
                ...await paginate({
                    ...pagination,
                    maxPerPage: 50,
                    defaultPerPage: 12,
                    getTotal: () => filteredGroups.length,
                    getItems: async ({ limit, offset }) => filteredGroups.slice(offset, offset + limit),
                }),
            };
        }

        const numericId = trimmed && /^#?\d+$/.test(trimmed)
            ? Number(trimmed.replace(/^#/, ""))
            : null;

        const where = trimmed
            ? or(
                like(books.name, `%${trimmed}%`),
                like(books.apiId, `%${trimmed}%`),
                like(books.publishers, `%${trimmed}%`),
                numericId !== null ? eq(books.id, numericId) : undefined,
                exists(
                    db.select({ id: booksAuthors.id })
                        .from(booksAuthors)
                        .where(and(eq(booksAuthors.mediaId, books.id), like(booksAuthors.name, `%${trimmed}%`))),
                ),
            )
            : undefined;

        const results = await paginate<AdminBookMergeItem>({
            ...pagination,
            maxPerPage: 50,
            defaultPerPage: 20,
            getTotal: () => db
                .select({ total: count() })
                .from(books)
                .where(where)
                .get()!.total,
            getItems: async ({ limit, offset }) => db
                .select(selection)
                .from(books)
                .where(where)
                .orderBy(desc(usersCountExpr), titleOrder, asc(books.id))
                .limit(limit)
                .offset(offset)
                .all(),
        });

        return { kind: "catalog" as const, duplicateAuthorsCount, pendingSuggestionsCount, ...results };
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
            const matchedSources = new Set(matchedRows.map(row => row.name));

            db.insert(booksAuthors)
                .values(affectedBookIds.map(mediaId => ({ mediaId, name: canonicalName })))
                .onConflictDoNothing()
                .run();

            db.delete(booksAuthors)
                .where(inArray(booksAuthors.name, [...matchedSources]))
                .run();

            return {
                targetName: canonicalName,
                mergedAuthorCount: matchedSources.size,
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
            ))
            .get()!.total;

        const targetActivityKeys = new Set(
            db.select({
                userId: userMediaMonthlyActivity.userId,
                monthBucket: userMediaMonthlyActivity.monthBucket,
            })
                .from(userMediaMonthlyActivity)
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
            })
            .from(userMediaMonthlyActivity)
            .where(and(
                eq(userMediaMonthlyActivity.mediaType, MediaType.BOOKS),
                inArray(userMediaMonthlyActivity.mediaId, sourceBookIds),
            ))
            .all();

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
                userId: booksList.userId,
                mediaId: booksList.mediaId,
                status: booksList.status,
                total: booksList.total,
                rating: booksList.rating,
                comment: booksList.comment,
                favorite: booksList.favorite,
                actualPage: booksList.actualPage,
                customCover: booksList.customCover,
                addedAt: booksList.addedAt,
                lastUpdated: booksList.lastUpdated,
            })
            .from(booksList)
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
                nonPlanned,
                richness,
                total: row.total,
                updatedMs: Number.isFinite(updatedMs) ? updatedMs : 0,
                isTarget: row.mediaId === targetBookId ? 1 : 0,
                id: row.id,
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
                && sourceCoverFilename !== targetCoverFilename
                    ? sourceCoverFilename
                    : undefined;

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

        // Remove stale WCF catalog entries, resolved merge suggestions, and source books (cascades authors, genres, review markers)
        db.delete(whichCameFirstMedia)
            .where(and(
                eq(whichCameFirstMedia.mediaType, MediaType.BOOKS),
                inArray(whichCameFirstMedia.mediaId, sourceBookIds),
            )).run();

        reconcileBookMergeSuggestionsOnBookRemoval(sourceBookIds, targetBookId);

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

    static dismissBookMergeSuggestion(suggestionId: number) {
        return !!getDbClient()
            .update(bookMergeSuggestion)
            .set({ status: "dismissed", reviewedAt: sql`datetime('now')` })
            .where(and(
                eq(bookMergeSuggestion.id, suggestionId),
                eq(bookMergeSuggestion.status, "pending"),
            )).returning({ id: bookMergeSuggestion.id })
            .get();
    }

    static getBookMergeReviewProgress(precomputedByAuthor?: Map<string, AuthorReviewGroup>): AdminBookMergeReviewProgress {
        const db = getDbClient();

        const totalBooks = db.select({ total: count() }).from(books).get()!.total;
        const reviewedBooks = db.select({ total: count() }).from(bookMergeReview).get()!.total;

        const suggestionCounts = db
            .select({ status: bookMergeSuggestion.status, total: count() })
            .from(bookMergeSuggestion)
            .groupBy(bookMergeSuggestion.status)
            .all();

        let pendingSuggestions = 0;
        let dismissedSuggestions = 0;

        for (const row of suggestionCounts) {
            if (row.status === "pending") pendingSuggestions = row.total;
            else if (row.status === "dismissed") dismissedSuggestions = row.total;
        }

        const byAuthor = precomputedByAuthor ?? getAuthorsByReviewStatus(db);

        let unreviewedAuthorsWithMultipleBooks = 0;
        for (const group of byAuthor.values()) {
            if (group.bookIds.size > 1 && group.unreviewedIds.size > 0) {
                unreviewedAuthorsWithMultipleBooks += 1;
            }
        }

        return {
            totalBooks,
            reviewedBooks,
            pendingSuggestions,
            dismissedSuggestions,
            unreviewedAuthorsWithMultipleBooks,
            unreviewedBooks: Math.max(0, totalBooks - reviewedBooks),
        };
    }

    static getBooksForLlmGrouping(input: AdminBooksForGroupingInput) {
        const db = getDbClient();
        const usersCountExpr = sql<number>`(SELECT COUNT(*) FROM ${booksList} WHERE ${booksList.mediaId} = ${books.id})`;

        const loadBooksByIds = (bookIds: number[]) => {
            if (bookIds.length === 0) return [];

            const uniqueIds = [...new Set(bookIds)];
            const rows = db
                .select({
                    id: books.id,
                    name: books.name,
                    pages: books.pages,
                    language: books.language,
                    synopsis: books.synopsis,
                    publishers: books.publishers,
                    releaseDate: books.releaseDate,
                    reviewedAt: bookMergeReview.reviewedAt,
                    usersCount: usersCountExpr.as("users_count"),
                    authors: mediaRelationArray(booksAuthors, books.id, { name: booksAuthors.name }, booksAuthors.id),
                })
                .from(books)
                .leftJoin(bookMergeReview, eq(bookMergeReview.bookId, books.id))
                .where(inArray(books.id, uniqueIds))
                .all();

            return rows.map(row => ({
                id: row.id,
                name: row.name,
                pages: row.pages,
                language: row.language,
                publishers: row.publishers,
                usersCount: row.usersCount,
                releaseDate: row.releaseDate,
                reviewed: row.reviewedAt !== null,
                synopsis: truncateSynopsis(row.synopsis),
                authors: row.authors.map(author => author.name),
            }));
        };

        const loadExistingSuggestions = (bookIds: number[]) => {
            if (bookIds.length === 0) return [];

            const suggestionIds = db
                .selectDistinct({ suggestionId: bookMergeSuggestionBook.suggestionId })
                .from(bookMergeSuggestionBook)
                .where(inArray(bookMergeSuggestionBook.bookId, [...new Set(bookIds)]))
                .all()
                .map(row => row.suggestionId);

            if (suggestionIds.length === 0) return [];

            const suggestions = db
                .select({
                    id: bookMergeSuggestion.id,
                    status: bookMergeSuggestion.status,
                    reason: bookMergeSuggestion.reason,
                    confidence: bookMergeSuggestion.confidence,
                    targetBookId: bookMergeSuggestion.targetBookId,
                }).from(bookMergeSuggestion)
                .where(inArray(bookMergeSuggestion.id, suggestionIds))
                .orderBy(desc(bookMergeSuggestion.id))
                .all();

            const bookIdsBySuggestion = getBookMergeSuggestionBookIdsMap(db, suggestionIds);

            return suggestions.map(suggestion => ({
                ...suggestion,
                bookIds: (bookIdsBySuggestion.get(suggestion.id) ?? []).sort((a, b) => a - b),
            }));
        };

        if (input.mode === "authors") {
            const byAuthor = getAuthorsByReviewStatus(db);
            const progress = AdminBookMergeRepository.getBookMergeReviewProgress(byAuthor);

            if (input.author) {
                const matchedAuthors: string[] = [];
                const matchingBookIds = new Set<number>();

                const targetKey = normalizeBookMatch(input.author);
                const exactGroup = byAuthor.get(targetKey);

                if (exactGroup) {
                    matchedAuthors.push(exactGroup.name);
                    for (const id of exactGroup.bookIds) matchingBookIds.add(id);
                }
                else if (targetKey) {
                    for (const [key, group] of byAuthor) {
                        if (!key.includes(targetKey)) continue;
                        matchedAuthors.push(group.name);
                        for (const id of group.bookIds) matchingBookIds.add(id);
                    }
                }

                const limit = Math.min(input.limit ?? 50, 100);
                const offset = (input.page - 1) * limit;
                const matchingIds = [...matchingBookIds];

                const pageIds = matchingIds.length > 0
                    ? db.select({ id: books.id })
                        .from(books)
                        .where(inArray(books.id, matchingIds))
                        .orderBy(sql`${books.name} COLLATE NOCASE`, asc(books.id))
                        .limit(limit)
                        .offset(offset)
                        .all()
                        .map(row => row.id)
                    : [];

                const bookById = new Map(loadBooksByIds(pageIds).map(book => [book.id, book]));
                const pageBooks = pageIds.flatMap(id => bookById.get(id) ?? []);

                return {
                    progress,
                    matchedAuthors,
                    page: input.page,
                    books: pageBooks,
                    mode: "authors" as const,
                    total: matchingIds.length,
                    pages: Math.ceil(matchingIds.length / limit),
                    existingSuggestions: loadExistingSuggestions(pageIds),
                };
            }

            const maxBooksPerAuthor = 60;
            const limit = Math.min(input.limit ?? 10, 30);

            const candidates = Array.from(byAuthor, ([key, group]) => ({
                key,
                name: group.name,
                bookCount: group.bookIds.size,
                unreviewedCount: group.unreviewedIds.size,
                bookIds: [
                    ...[...group.unreviewedIds].sort((a, b) => a - b),
                    ...[...group.bookIds].filter(id => !group.unreviewedIds.has(id)).sort((a, b) => a - b),
                ],
            })).filter(author => author.bookCount > 1 && (input.includeReviewed || author.unreviewedCount > 0))
                .sort((a, b) => (input.includeReviewed ? 0 : b.unreviewedCount - a.unreviewedCount)
                    || (b.bookCount - a.bookCount)
                    || a.key.localeCompare(b.key));

            const offset = (input.page - 1) * limit;
            const pageAuthors = candidates.slice(offset, offset + limit);

            const fetchedIds = pageAuthors.flatMap(author => author.bookIds.slice(0, maxBooksPerAuthor));
            const bookById = new Map(loadBooksByIds(fetchedIds).map(book => [book.id, book]));

            const authors = pageAuthors.map(author => ({
                key: author.key,
                name: author.name,
                bookCount: author.bookCount,
                unreviewedCount: author.unreviewedCount,
                truncated: author.bookIds.length > maxBooksPerAuthor,
                books: author.bookIds
                    .slice(0, maxBooksPerAuthor)
                    .flatMap(id => bookById.get(id) ?? [])
                    .sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id),
            }));

            return {
                authors,
                progress,
                page: input.page,
                mode: "authors" as const,
                totalAuthors: candidates.length,
                pages: Math.ceil(candidates.length / limit),
                hasMore: candidates.length > offset + pageAuthors.length,
                existingSuggestions: loadExistingSuggestions(fetchedIds),
            };
        }

        const progress = AdminBookMergeRepository.getBookMergeReviewProgress();

        if (input.mode === "unreviewed") {
            const limit = Math.min(input.limit ?? 50, 100);
            const baseWhere = input.includeReviewed ? undefined : isNull(bookMergeReview.bookId);
            const pageWhere = input.cursor ? and(baseWhere, gt(books.id, input.cursor)) : baseWhere;

            const total = db
                .select({ total: count() })
                .from(books)
                .leftJoin(bookMergeReview, eq(bookMergeReview.bookId, books.id))
                .where(baseWhere)
                .get()!.total;

            const rows = db
                .select({ id: books.id })
                .from(books)
                .leftJoin(bookMergeReview, eq(bookMergeReview.bookId, books.id))
                .where(pageWhere)
                .orderBy(asc(books.id))
                .limit(limit + 1)
                .all()
                .map(row => row.id);

            const hasMore = rows.length > limit;
            const pageIds = rows.slice(0, limit);
            const nextCursor = hasMore ? pageIds[pageIds.length - 1]! : null;

            const bookById = new Map(loadBooksByIds(pageIds).map(book => [book.id, book]));
            const pageBooks = pageIds.flatMap(id => bookById.get(id) ?? []);

            return {
                total,
                hasMore,
                progress,
                nextCursor,
                books: pageBooks,
                mode: "unreviewed" as const,
                existingSuggestions: loadExistingSuggestions(pageIds),
            };
        }

        const trimmed = input.query!.trim();
        const numericId = /^#?\d+$/.test(trimmed) ? Number(trimmed.replace(/^#/, "")) : null;

        const limit = Math.min(input.limit ?? 30, 100);
        const offset = (input.page - 1) * limit;

        const where = or(
            like(books.name, `%${trimmed}%`),
            like(books.apiId, `%${trimmed}%`),
            like(books.publishers, `%${trimmed}%`),
            numericId !== null ? eq(books.id, numericId) : undefined,
            exists(db.select({ id: booksAuthors.id })
                .from(booksAuthors)
                .where(and(eq(booksAuthors.mediaId, books.id), like(booksAuthors.name, `%${trimmed}%`))),
            ),
        );

        const total = db.select({ total: count() }).from(books).where(where).get()!.total;
        const pageIds = db
            .select({ id: books.id })
            .from(books)
            .where(where)
            .orderBy(desc(usersCountExpr), sql`${books.name} COLLATE NOCASE`, asc(books.id))
            .limit(limit)
            .offset(offset)
            .all()
            .map(row => row.id);

        const bookById = new Map(loadBooksByIds(pageIds).map(book => [book.id, book]));
        const pageBooks = pageIds.flatMap(id => bookById.get(id) ?? []);

        return {
            total,
            progress,
            query: trimmed,
            books: pageBooks,
            page: input.page,
            mode: "search" as const,
            pages: Math.ceil(total / limit),
            existingSuggestions: loadExistingSuggestions(pageIds),
        };
    }

    static proposeBookMerges(input: AdminProposeBookMergesInput) {
        return withTransaction(() => {
            const db = getDbClient();

            const allReferencedIds = new Set<number>(input.markReviewedBookIds ?? []);
            for (const proposal of input.proposals) {
                allReferencedIds.add(proposal.targetBookId);
                for (const id of proposal.sourceBookIds) allReferencedIds.add(id);
            }

            const existingIds = new Set(
                allReferencedIds.size > 0
                    ? db.select({ id: books.id }).from(books).where(inArray(books.id, [...allReferencedIds])).all().map(row => row.id)
                    : [],
            );

            const candidateGroupKeys = input.proposals.map(proposal =>
                formatBookMergeGroupKey([proposal.targetBookId, ...proposal.sourceBookIds]),
            );

            const existingByKey = new Map(
                candidateGroupKeys.length > 0
                    ? db.select({
                        id: bookMergeSuggestion.id,
                        status: bookMergeSuggestion.status,
                        groupKey: bookMergeSuggestion.groupKey,
                    }).from(bookMergeSuggestion)
                        .where(inArray(bookMergeSuggestion.groupKey, [...new Set(candidateGroupKeys)]))
                        .all()
                        .map(row => [row.groupKey, row])
                    : [],
            );

            const seenKeys = new Set<string>();
            const created: {
                id: number;
                confidence: string;
                targetBookId: number;
                sourceBookIds: number[];
            }[] = [];

            const skipped: {
                targetBookId: number;
                sourceBookIds: number[];
                reason: "book_not_found" | "already_pending" | "already_dismissed",
            }[] = [];

            const reviewedBookIds = new Set<number>((input.markReviewedBookIds ?? []).filter(id => existingIds.has(id)));

            for (const proposal of input.proposals) {
                const memberIds = [proposal.targetBookId, ...proposal.sourceBookIds];
                if (memberIds.some(id => !existingIds.has(id))) {
                    skipped.push({
                        reason: "book_not_found",
                        targetBookId: proposal.targetBookId,
                        sourceBookIds: proposal.sourceBookIds,
                    });
                    continue;
                }

                const groupKey = formatBookMergeGroupKey(memberIds);
                const existing = existingByKey.get(groupKey);
                if (existing) {
                    skipped.push({
                        targetBookId: proposal.targetBookId,
                        sourceBookIds: proposal.sourceBookIds,
                        reason: existing.status === "dismissed" ? "already_dismissed" : "already_pending",
                    });
                    continue;
                }

                if (seenKeys.has(groupKey)) {
                    skipped.push({
                        reason: "already_pending",
                        targetBookId: proposal.targetBookId,
                        sourceBookIds: proposal.sourceBookIds,
                    });
                    continue;
                }

                seenKeys.add(groupKey);
                const [inserted] = db
                    .insert(bookMergeSuggestion)
                    .values({
                        groupKey,
                        status: "pending",
                        reason: proposal.reason,
                        confidence: proposal.confidence,
                        targetBookId: proposal.targetBookId,
                    }).returning({ id: bookMergeSuggestion.id })
                    .all();

                db.insert(bookMergeSuggestionBook)
                    .values(memberIds.map(bookId => ({ suggestionId: inserted.id, bookId })))
                    .run();

                created.push({
                    id: inserted.id,
                    confidence: proposal.confidence,
                    targetBookId: proposal.targetBookId,
                    sourceBookIds: proposal.sourceBookIds,
                });

                for (const id of memberIds) reviewedBookIds.add(id);
            }

            upsertReviewedBooks(db, reviewedBookIds);

            return {
                created,
                skipped,
                createdCount: created.length,
                reviewedCount: reviewedBookIds.size,
            };
        });
    }

    static markBooksReviewed(input: AdminMarkBooksReviewedInput) {
        return withTransaction(() => {
            const db = getDbClient();

            if (input.reset) {
                const cleared = db.delete(bookMergeReview)
                    .returning({ bookId: bookMergeReview.bookId })
                    .all()
                    .length;

                return { reset: true, clearedCount: cleared };
            }

            const requestedIds = [...new Set(input.bookIds!)];
            const existingIds = new Set(
                db.select({ id: books.id })
                    .from(books)
                    .where(inArray(books.id, requestedIds))
                    .all()
                    .map(row => row.id),
            );

            const validIds = requestedIds.filter(id => existingIds.has(id));
            const missingBookIds = requestedIds.filter(id => !existingIds.has(id));

            upsertReviewedBooks(db, validIds);

            return {
                reset: false,
                missingBookIds,
                markedCount: validIds.length,
            };
        });
    }

    static listBookMergeSuggestions({ status, limit }: AdminListBookMergeSuggestionsInput) {
        const db = getDbClient();

        const rows = db
            .select({
                id: bookMergeSuggestion.id,
                status: bookMergeSuggestion.status,
                reason: bookMergeSuggestion.reason,
                createdAt: bookMergeSuggestion.createdAt,
                reviewedAt: bookMergeSuggestion.reviewedAt,
                confidence: bookMergeSuggestion.confidence,
                targetBookId: bookMergeSuggestion.targetBookId,
            }).from(bookMergeSuggestion)
            .where(status === "all" ? undefined : eq(bookMergeSuggestion.status, status))
            .orderBy(desc(bookMergeSuggestion.id))
            .limit(limit)
            .all();

        if (rows.length === 0) return [];

        const bookIdsBySuggestion = getBookMergeSuggestionBookIdsMap(db, rows.map(row => row.id));
        const bookIds = [...new Set([...bookIdsBySuggestion.values()].flat())];
        const bookRows = bookIds.length > 0
            ? db.select({
                id: books.id,
                name: books.name,
                pages: books.pages,
                language: books.language,
                authors: mediaRelationArray(booksAuthors, books.id, { name: booksAuthors.name }, booksAuthors.id),
            }).from(books)
                .where(inArray(books.id, bookIds))
                .all()
            : [];

        const bookById = new Map(bookRows.map(book => [book.id, {
            id: book.id,
            name: book.name,
            pages: book.pages,
            language: book.language,
            authors: book.authors.map(author => author.name),
        }]));

        return rows.map(row => ({
            ...row,
            books: (bookIdsBySuggestion.get(row.id) ?? []).flatMap(id => bookById.get(id) ?? []),
        }));
    }
}


const normalizeBookMatch = (value: string) => value.normalize("NFKD").toLowerCase()
    .replace(/(\p{Script=Latin})\p{M}+/gu, "$1")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();

const truncateSynopsis = (synopsis: string | null) => {
    if (!synopsis) return null;
    const collapsed = synopsis.replace(/\s+/g, " ").trim();

    if (!collapsed) return null;
    return collapsed.length > 240 ? `${collapsed.slice(0, 237)}...` : collapsed;
};

const getAuthorsByReviewStatus = (db: DbClient) => {
    const authorRows = db
        .select({
            name: booksAuthors.name,
            bookId: booksAuthors.mediaId,
            reviewed: sql<number>`CASE WHEN ${bookMergeReview.bookId} IS NULL THEN 0 ELSE 1 END`,
        }).from(booksAuthors)
        .leftJoin(bookMergeReview, eq(bookMergeReview.bookId, booksAuthors.mediaId))
        .all();

    const byAuthor = new Map<string, AuthorReviewGroup>();
    for (const row of authorRows) {
        const key = normalizeBookMatch(row.name);
        if (!key) continue;

        const group = byAuthor.get(key) ?? {
            name: row.name,
            bookIds: new Set<number>(),
            unreviewedIds: new Set<number>(),
        };

        group.bookIds.add(row.bookId);
        if (!row.reviewed) group.unreviewedIds.add(row.bookId);
        byAuthor.set(key, group);
    }

    return byAuthor;
};

const upsertReviewedBooks = (db: DbClient, bookIds: Iterable<number>) => {
    const values = [...bookIds].map(bookId => ({ bookId }));
    if (values.length === 0) return;

    db.insert(bookMergeReview)
        .values(values)
        .onConflictDoUpdate({
            target: bookMergeReview.bookId,
            set: { reviewedAt: sql`CURRENT_TIMESTAMP` },
        }).run();
};

const areMiddleTokensCompatible = (left: string[], right: string[]) => {
    if (left.length === 0 || right.length === 0) return true;
    const len = Math.min(left.length, right.length);
    for (let i = 0; i < len; i++) {
        const a = left[i];
        const b = right[i];
        if (a !== b && !(a.length === 1 && b.startsWith(a)) && !(b.length === 1 && a.startsWith(b))) {
            return false;
        }
    }
    return true;
};

const groupDuplicateAuthors = (bookIdsByAuthor: Map<string, Set<number>>): AdminDuplicateAuthorGroup[] => {
    const entries = [...bookIdsByAuthor.entries()]
        .map(([name, bookIds]) => {
            const normalized = normalizeBookMatch(name);
            const tokens = normalized ? normalized.split(" ") : [];
            return {
                name,
                tokens,
                normalized,
                bookCount: bookIds.size,
                compact: tokens.join(""),
                sortedTokens: tokens.length >= 2 ? [...tokens].sort().join(" ") : null,
            };
        })
        .filter(entry => entry.normalized.length > 0);

    if (entries.length < 2) return [];

    const parent = Array.from({ length: entries.length }, (_, idx) => idx);
    const find = (idx: number): number => {
        while (parent[idx] !== idx) {
            parent[idx] = parent[parent[idx]];
            idx = parent[idx];
        }
        return idx;
    };
    const union = (a: number, b: number) => {
        const rootA = find(a);
        const rootB = find(b);
        if (rootA !== rootB) parent[rootB] = rootA;
    };

    const linkByKey = (getKey: (entry: typeof entries[number]) => string | null) => {
        const firstIndexByKey = new Map<string, number>();
        entries.forEach((entry, idx) => {
            const key = getKey(entry);
            if (!key) return;
            const prev = firstIndexByKey.get(key);
            if (prev === undefined) firstIndexByKey.set(key, idx);
            else union(prev, idx);
        });
    };

    // 1. Exact normalized (case/accents/punctuation), collapsed initials, and reversed "Last, First"
    linkByKey(entry => entry.normalized);
    linkByKey(entry => entry.compact);
    linkByKey(entry => entry.sortedTokens);

    // 2. Initial + same surname (e.g. "F. Dostoevsky" <-> "Fyodor Dostoevsky"),
    // only when there is a single unambiguous full-name candidate in the bucket.
    const bySurnameInitial = new Map<string, number[]>();
    entries.forEach((entry, idx) => {
        if (entry.tokens.length < 2) return;
        const last = entry.tokens[entry.tokens.length - 1];
        if (last.length < 4) return;
        const bucketKey = `${entry.tokens[0][0]}:${last}`;
        const bucket = bySurnameInitial.get(bucketKey) ?? [];
        bucket.push(idx);
        bySurnameInitial.set(bucketKey, bucket);
    });

    for (const bucket of bySurnameInitial.values()) {
        const initialIndices = bucket.filter(idx => entries[idx].tokens[0].length === 1);
        const fullIndices = bucket.filter(idx => entries[idx].tokens[0].length > 1);
        if (initialIndices.length === 0 || fullIndices.length === 0) continue;

        for (const initialIdx of initialIndices) {
            const initialEntry = entries[initialIdx];
            const compatibleFull = fullIndices.filter(fullIdx =>
                areMiddleTokensCompatible(initialEntry.tokens.slice(1, -1), entries[fullIdx].tokens.slice(1, -1)),
            );
            const distinctFullRoots = new Set(compatibleFull.map(find));
            if (distinctFullRoots.size === 1) {
                union(initialIdx, compatibleFull[0]);
            }
        }
    }

    // 3. Close spelling / typo variants (bounded Levenshtein within first-letter buckets)
    const byFirstChar = new Map<string, number[]>();
    entries.forEach((entry, idx) => {
        if (entry.normalized.length < 7) return;
        const ch = entry.normalized[0];
        const bucket = byFirstChar.get(ch) ?? [];
        bucket.push(idx);
        byFirstChar.set(ch, bucket);
    });

    for (const bucket of byFirstChar.values()) {
        for (let i = 0; i < bucket.length; i++) {
            const idxA = bucket[i];
            const a = entries[idxA];
            for (let j = i + 1; j < bucket.length; j++) {
                const idxB = bucket[j];
                if (find(idxA) === find(idxB)) continue;
                const b = entries[idxB];

                const minLen = Math.min(a.normalized.length, b.normalized.length);
                const maxDist = minLen >= 11 ? 2 : 1;
                if (Math.abs(a.normalized.length - b.normalized.length) > maxDist) continue;

                if (a.tokens.length >= 2 && b.tokens.length >= 2) {
                    const aFirst = a.tokens[0];
                    const bFirst = b.tokens[0];
                    const firstMax = Math.min(aFirst.length, bFirst.length) >= 5 ? 1 : 0;
                    if (levenshteinDistance(aFirst, bFirst, firstMax) > firstMax) continue;

                    const aLast = a.tokens[a.tokens.length - 1];
                    const bLast = b.tokens[b.tokens.length - 1];
                    const lastMax = Math.min(aLast.length, bLast.length) >= 8 ? 2 : 1;
                    if (levenshteinDistance(aLast, bLast, lastMax) > lastMax) continue;
                }

                if (levenshteinDistance(a.normalized, b.normalized, maxDist) <= maxDist) {
                    union(idxA, idxB);
                }
            }
        }
    }

    const grouped = new Map<number, AdminAuthorVariant[]>();
    entries.forEach((entry, idx) => {
        const root = find(idx);
        const list = grouped.get(root) ?? [];
        list.push({ name: entry.name, bookCount: entry.bookCount });
        grouped.set(root, list);
    });

    return [...grouped.values()]
        .filter(variants => variants.length > 1)
        .map(variants => {
            const sorted = variants.sort((a, b) => b.bookCount - a.bookCount || a.name.localeCompare(b.name));
            const distinctBookIds = new Set<number>();
            for (const variant of sorted) {
                for (const id of bookIdsByAuthor.get(variant.name)!) distinctBookIds.add(id);
            }
            return {
                variants: sorted,
                totalBooks: distinctBookIds.size,
                key: sorted.map(v => v.name).sort().join("|"),
            };
        })
        .sort((a, b) => b.totalBooks - a.totalBooks || b.variants.length - a.variants.length || a.variants[0].name.localeCompare(b.variants[0].name));
};
