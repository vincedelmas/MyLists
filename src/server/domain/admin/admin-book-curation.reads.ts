import {MediaType} from "@/shared/utils/enums";
import {paginate} from "@/server/database/pagination";
import {getDbClient} from "@/server/database/async-storage";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import type {AdminBookCurationSearch} from "@/shared/schemas/admin.schema";
import {and, asc, count, desc, eq, exists, inArray, like, or, sql} from "drizzle-orm";
import {
    type AuthorMergeSuggestionPayload,
    bookCurationEdit,
    bookCurationSuggestion,
    type BookMergeSuggestionPayload,
    books,
    booksAuthors,
    booksGenre,
    booksList,
    collectionItems,
    user,
    userMediaMonthlyActivity,
} from "@/server/database/schema";


const findBooksByIds = (bookIds: number[]) => {
    if (bookIds.length === 0) return [];

    return getDbClient()
        .select({ id: books.id, name: books.name })
        .from(books)
        .where(inArray(books.id, bookIds))
        .all();
};


export const assertMergeBooksExist = (targetBookId: number, sourceBookIds: number[], refreshHint = false) => {
    const existing = findBooksByIds([targetBookId, ...sourceBookIds]);
    const existingIds = new Set(existing.map(book => book.id));

    if (!existingIds.has(targetBookId)) {
        throw rpcErrors.BAD_REQUEST({ message: "Target book no longer exists." });
    }

    if (sourceBookIds.some(id => !existingIds.has(id))) {
        const suffix = refreshHint ? " Refresh the list and try again." : "";
        throw rpcErrors.BAD_REQUEST({ message: `One or more selected source books no longer exist.${suffix}` });
    }
};


export const getBookCurationInbox = ({ view = "book-merges", search, ...pagination }: AdminBookCurationSearch) => {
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
        })
        .from(bookCurationSuggestion)
        .where(eq(bookCurationSuggestion.status, "pending"))
        .groupBy(bookCurationSuggestion.kind)
        .all();

    let pendingBookMergesCount = 0;
    let pendingAuthorMergesCount = 0;

    for (const row of countRows) {
        if (row.kind === "book_merge") pendingBookMergesCount = row.total;
        else pendingAuthorMergesCount = row.total;
    }

    const bookTotals = db
        .select({
            totalBooks: count(),
            booksWithCovers: sql<number>`COALESCE(SUM(CASE WHEN ${books.imageCover} != 'default.jpg' THEN 1 ELSE 0 END), 0)`,
            booksWithSynopsis: sql<number>`COALESCE(SUM(CASE WHEN ${books.synopsis} IS NOT NULL AND trim(${books.synopsis}) != '' AND trim(${books.synopsis}) != 'No Description Found' THEN 1 ELSE 0 END), 0)`,
        })
        .from(books)
        .get()!;

    const booksWithGenres = db
        .select({ total: sql<number>`COUNT(DISTINCT ${booksGenre.mediaId})` })
        .from(booksGenre)
        .get()!.total;

    const directEditsCount = db.select({ total: count() }).from(bookCurationEdit).get()!.total;

    const catalogHealth = {
        booksWithGenres,
        totalBooks: bookTotals.totalBooks,
        booksWithCovers: bookTotals.booksWithCovers,
        booksWithSynopsis: bookTotals.booksWithSynopsis,
    };

    const counts = {
        catalogHealth,
        directEditsCount,
        pendingBookMergesCount,
        pendingAuthorMergesCount,
    };

    const loadBooksMap = (bookIds: number[]) => {
        const uniqueIds = [...new Set(bookIds)];

        const rows = uniqueIds.length > 0
            ? db.select(bookSelection).from(books).where(inArray(books.id, uniqueIds)).all()
            : [];

        return new Map(rows.map(book => [book.id, book]));
    };

    const loadPendingSuggestions = (kind: "book_merge" | "author_merge") => db
        .select({
            id: bookCurationSuggestion.id,
            reason: bookCurationSuggestion.reason,
            payload: bookCurationSuggestion.payload,
        })
        .from(bookCurationSuggestion)
        .where(and(
            eq(bookCurationSuggestion.kind, kind),
            eq(bookCurationSuggestion.status, "pending"),
        ))
        .orderBy(desc(bookCurationSuggestion.id))
        .all();

    const paginateArray = <T>(items: T[], defaultPerPage: number) => paginate({
        ...pagination,
        maxPerPage: 50,
        defaultPerPage,
        getTotal: () => items.length,
        getItems: ({ limit, offset }) => items.slice(offset, offset + limit),
    });

    const matchesAuthor = (term: string) => exists(db
        .select({ id: booksAuthors.id })
        .from(booksAuthors)
        .where(and(eq(booksAuthors.mediaId, books.id), like(booksAuthors.name, `%${term}%`))),
    );

    if (view === "book-merges") {
        const rows = loadPendingSuggestions("book_merge");

        const allIds = rows.flatMap(row => {
            const payload = row.payload as BookMergeSuggestionPayload;
            return [payload.targetBookId, ...payload.sourceBookIds];
        });

        const bookById = loadBooksMap(allIds);

        let items = rows.flatMap(row => {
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
            ...paginateArray(items, 5),
        };
    }

    if (view === "author-merges") {
        const rows = loadPendingSuggestions("author_merge");

        const referencedNames = [...new Set(rows.flatMap(row => {
            const payload = row.payload as AuthorMergeSuggestionPayload;
            return [payload.targetName, ...payload.sourceNames];
        }))];

        const authorCounts = new Map<string, number>();
        if (referencedNames.length > 0) {
            const authorCountRows = db
                .select({
                    name: booksAuthors.name,
                    bookCount: count(booksAuthors.mediaId),
                })
                .from(booksAuthors)
                .where(inArray(booksAuthors.name, referencedNames))
                .groupBy(booksAuthors.name)
                .all();

            for (const row of authorCountRows) {
                authorCounts.set(row.name, row.bookCount);
            }
        }

        let items = rows.flatMap(row => {
            const payload = row.payload as AuthorMergeSuggestionPayload;

            const sources = payload.sourceNames
                .map(name => ({ name, bookCount: authorCounts.get(name) ?? 0 }))
                .filter(source => source.bookCount > 0)
                .sort((a, b) => b.bookCount - a.bookCount || a.name.localeCompare(b.name));

            if (sources.length === 0) return [];

            return [{
                sources,
                id: row.id,
                reason: row.reason,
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
        const matchingAuthors = trimmed
            ? db
                .select({
                    name: booksAuthors.name,
                    bookCount: count(booksAuthors.mediaId),
                })
                .from(booksAuthors)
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
            ...paginateArray(items, 10),
        };
    }

    if (view === "edits") {
        const editsWhere = trimmed
            ? or(
                numericId !== null ? eq(bookCurationEdit.bookId, numericId) : undefined,
                like(books.name, `%${trimmed}%`),
                like(books.publishers, `%${trimmed}%`),
                like(sql`COALESCE(${bookCurationEdit.nextGenres}, '')`, `%${trimmed}%`),
                matchesAuthor(trimmed),
            )
            : undefined;

        return {
            ...counts,
            kind: "edits" as const,
            ...paginate({
                ...pagination,
                maxPerPage: 50,
                defaultPerPage: 15,
                getTotal: () => db
                    .select({ total: count() })
                    .from(bookCurationEdit)
                    .innerJoin(books, eq(books.id, bookCurationEdit.bookId))
                    .where(editsWhere)
                    .get()!.total,
                getItems: ({ limit, offset }) => db
                    .select({
                        id: bookCurationEdit.id,
                        createdAt: bookCurationEdit.createdAt,
                        nextGenres: bookCurationEdit.nextGenres,
                        previousGenres: bookCurationEdit.previousGenres,
                        nextSynopsis: bookCurationEdit.nextSynopsis,
                        previousSynopsis: bookCurationEdit.previousSynopsis,
                        synopsisUpdated: bookCurationEdit.synopsisUpdated,
                        book: bookSelection,
                    })
                    .from(bookCurationEdit)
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
            matchesAuthor(trimmed),
        )
        : undefined;

    return {
        ...counts,
        kind: "catalog" as const,
        ...paginate({
            ...pagination,
            maxPerPage: 50,
            defaultPerPage: 12,
            getTotal: () => db.select({ total: count() }).from(books).where(where).get()!.total,
            getItems: ({ limit, offset }) => db
                .select(bookSelection)
                .from(books)
                .where(where)
                .orderBy(desc(usersCountExpr), asc(titleOrder), asc(books.id))
                .limit(limit)
                .offset(offset)
                .all(),
        }),
    };
};


export const getBookMergePreview = (targetBookId: number, sourceBookIds: number[]) => {
    assertMergeBooksExist(targetBookId, sourceBookIds);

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
        overlappingUsers: [...overlappingById.values()],
    };
};
