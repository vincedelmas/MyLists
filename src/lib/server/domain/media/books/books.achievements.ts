import {and, asc, count, desc, eq, sql} from "drizzle-orm";
import {AchievementCategory, Status} from "@/lib/utils/enums";
import {getDbClient} from "@/lib/server/database/async-storage";
import {books, booksAuthors, booksList} from "@/lib/server/database/schema";
import {BookServerDefinition} from "@/lib/media-definitions/books/book.definition.server";
import {AchievementCalculation, defineAchievementCatalog} from "@/lib/server/domain/achievements/achievement-catalog";
import {createAchievementQueries, memoizeEvaluation, pickTopPerUser} from "@/lib/server/domain/media/base/achievements-queries";


const BOOKS_STATS_MEMO_KEY = Symbol("booksCompletedStats");


export const createBooksAchievementCatalog = (definition: BookServerDefinition) => {
    const { identity, repository } = definition;
    const queries = createAchievementQueries(repository);

    const pickStat = (field: "completed" | "shortCount" | "longCount" | "classicCount" | "languageCount"): AchievementCalculation => {
        return (userId, scope) => {
            return memoizeEvaluation(scope, BOOKS_STATS_MEMO_KEY, () => {
                const langExpr = sql`lower(COALESCE(NULLIF(trim(${booksList.customLanguage}), ''), NULLIF(trim(${books.language}), '')))`;
                const releaseDateExpr = sql`COALESCE(NULLIF(trim(${booksList.customReleaseDate}), ''), NULLIF(trim(${books.releaseDate}), ''))`;

                return getDbClient()
                    .select({
                        userId: booksList.userId,
                        completed: count(booksList.mediaId),
                        languageCount: sql<number>`COUNT(DISTINCT ${langExpr})`,
                        longCount: sql<number>`COALESCE(SUM(CASE WHEN ${booksList.customPages} >= 800 THEN 1 ELSE 0 END), 0)`,
                        shortCount: sql<number>`COALESCE(SUM(CASE WHEN ${booksList.customPages} > 0 AND ${booksList.customPages} <= 150 THEN 1 ELSE 0 END), 0)`,
                        classicCount: sql<number>`
                        COALESCE(SUM(CASE WHEN substr(${releaseDateExpr}, 1, 4) 
                        GLOB '[0-9][0-9][0-9][0-9]' 
                        AND CAST(substr(${releaseDateExpr}, 1, 4) AS INTEGER) > 0 
                        AND CAST(substr(${releaseDateExpr}, 1, 4) AS INTEGER) < 1950 THEN 1 ELSE 0 END), 0)`,
                    }).from(booksList)
                    .innerJoin(books, eq(booksList.mediaId, books.id))
                    .where(and(eq(booksList.status, Status.COMPLETED), queries.userFilter(userId)))
                    .groupBy(booksList.userId)
                    .all();
            }).map(row => ({ userId: row.userId, value: row[field] }));
        }
    }

    const completedBooks = pickStat("completed");

    const authors: AchievementCalculation = (userId, scope) => {
        if (userId !== undefined && scope?.mediaId !== undefined) {
            const top = getDbClient()
                .get<{ userId: number; label: string; value: number }>(sql`
                    SELECT 
                    bl.user_id AS userId, 
                    ba.name AS label, 
                    COUNT(bl.media_id) AS value
                    FROM books_authors target_ba
                    CROSS JOIN books_authors ba ON ba.name = target_ba.name
                    CROSS JOIN books_list bl ON bl.media_id = ba.media_id AND bl.user_id = ${userId} AND bl.status = ${Status.COMPLETED}
                    WHERE target_ba.media_id = ${scope.mediaId}
                    GROUP BY bl.user_id, ba.name
                    ORDER BY value DESC, ba.name ASC
                    LIMIT 1
                `);

            return top
                ? [{ ...top, monotonic: true }]
                : [{ userId, value: 0, monotonic: true }];
        }

        const countCol = count(booksList.mediaId);
        const base = getDbClient()
            .select({
                count: countCol,
                userId: booksList.userId,
                label: booksAuthors.name,
            }).from(booksList)
            .innerJoin(booksAuthors, eq(booksList.mediaId, booksAuthors.mediaId))
            .where(and(eq(booksList.status, Status.COMPLETED), queries.userFilter(userId)))
            .groupBy(booksList.userId, booksAuthors.name);

        if (userId !== undefined) {
            const top = base
                .orderBy(desc(countCol), asc(booksAuthors.name))
                .limit(1)
                .get();

            return top ? [{ userId: top.userId, value: top.count, label: top.label }] : [];
        }

        return pickTopPerUser(base.all());
    };

    const pagesRead: AchievementCalculation = (userId) => {
        return getDbClient()
            .select({
                userId: booksList.userId,
                value: sql<number>`COALESCE(SUM(${booksList.total}), 0)`,
            }).from(booksList)
            .where(queries.userFilter(userId))
            .groupBy(booksList.userId)
            .all();
    };

    return defineAchievementCatalog({
        mediaType: identity.mediaType,
        category: AchievementCategory.BOOKS,
        entries: {
            books_first: {
                target: 1,
                shape: "circle",
                name: "Page One",
                pattern: "rings",
                icon: "open-book",
                triggers: ["completed"],
                calculate: completedBooks,
                description: "Complete your first book. Every library starts with one spine.",
            },
            books_10: {
                target: 10,
                shape: "circle",
                pattern: "rings",
                icon: "book-cover",
                name: "Shelf Starter",
                triggers: ["completed"],
                calculate: completedBooks,
                description: "Complete 10 books. A proper reading streak is underway.",
            },
            books_25: {
                target: 25,
                pattern: "rays",
                name: "Bookworm",
                shape: "octagon",
                icon: "book-pile",
                triggers: ["completed"],
                calculate: completedBooks,
                description: "Complete 25 books. Your bedside table tower is mostly under control.",
            },
            books_100: {
                name: "Bibliophile Conqueror",
                description: "Complete 100 books. A hundred new worlds conquered.",
                icon: "bookshelf",
                shape: "shield",
                pattern: "rays",
                target: 100,
                triggers: ["completed"],
                calculate: completedBooks,
            },
            books_author_5: {
                name: "Author Aficionado",
                description: "Complete 5 books by the same author. Devoted to their literary magic.",
                icon: "book-cover",
                shape: "hex",
                pattern: "dots",
                target: 5,
                triggers: ["completed"],
                calculate: authors,
            },
            books_pages_10000: {
                name: "Ten Thousand Pages",
                description: "Read 10,000 total pages across your book library.",
                icon: "scroll",
                shape: "octagon",
                pattern: "rings",
                target: 10000,
                triggers: ["progress", "completed", "redo", "book-details"],
                calculate: pagesRead,
            },
            books_pages_50000: {
                name: "Fifty Thousand Pages",
                description: "Read 50,000 total pages across your book library. An entire personal archive.",
                icon: "crown",
                shape: "shield",
                pattern: "rays",
                target: 50000,
                triggers: ["progress", "completed", "redo", "book-details"],
                calculate: pagesRead,
            },
            books_short_5: {
                name: "Quick Read Guru",
                description: "Complete 5 books with 150 pages or fewer. Concise storytelling at its best.",
                icon: "stopwatch",
                shape: "circle",
                pattern: "rings",
                target: 5,
                triggers: ["completed", "book-details"],
                calculate: pickStat("shortCount"),
            },
            books_long_3: {
                name: "Doorstopper",
                description: "Complete 3 books of 800+ pages. True literary stamina.",
                icon: "spell-book",
                shape: "octagon",
                pattern: "rays",
                target: 3,
                triggers: ["completed", "book-details"],
                calculate: pickStat("longCount"),
            },
            books_classic_5: {
                name: "Literary Classic",
                description: "Complete 5 classic books published before 1950. Timeless ink on paper.",
                icon: "scroll-quill",
                shape: "octagon",
                pattern: "rays",
                target: 5,
                triggers: ["completed", "book-details"],
                calculate: pickStat("classicCount"),
            },
            books_languages_2: {
                name: "Bilingual Reader",
                description: "Complete books in 2 different languages.",
                icon: "globe",
                shape: "hex",
                pattern: "rings",
                target: 2,
                triggers: ["completed", "book-details"],
                calculate: pickStat("languageCount"),
            },
            books_genres_6: {
                name: "Genre Wanderer",
                description: "Complete books across 6 different genres. Every shelf in the library explored.",
                icon: "dragon",
                shape: "hex",
                pattern: "rays",
                target: 6,
                triggers: ["completed"],
                calculate: queries.countDistinctGenres(),
            },
        },
    });
};
