import {AchievementCategory, Status} from "@/lib/utils/enums";
import {getDbClient} from "@/lib/server/database/async-storage";
import {and, asc, count, desc, eq, gt, gte, isNotNull, lt, lte, ne, sql} from "drizzle-orm";
import {manga, mangaAuthors, mangaList} from "@/lib/server/database/schema";
import {MangaServerDefinition} from "@/lib/media-definitions/manga/manga.definition.server";
import {createAchievementQueries, pickTopPerUser, summarizeLabeledRows} from "@/lib/server/domain/media/base/achievements-queries";
import {AchievementCalculation, defineAchievementCatalog} from "@/lib/server/domain/achievements/achievement-catalog";


export const createMangaAchievementCatalog = (definition: MangaServerDefinition) => {
    const { identity, repository } = definition;
    const { listTable } = repository.tables;
    const queries = createAchievementQueries(repository);

    const completedManga = queries.countList(eq(listTable.status, Status.COMPLETED));

    const shortManga: AchievementCalculation = (userId) => {
        return getDbClient()
            .select({ userId: mangaList.userId, value: count(mangaList.mediaId) })
            .from(mangaList)
            .innerJoin(manga, eq(mangaList.mediaId, manga.id))
            .where(and(
                eq(mangaList.status, Status.COMPLETED),
                isNotNull(manga.volumes),
                gt(manga.volumes, 0),
                lte(manga.volumes, 5),
                queries.userFilter(userId),
            ))
            .groupBy(mangaList.userId)
            .all();
    };

    const longManga: AchievementCalculation = (userId) => {
        return getDbClient()
            .select({ userId: mangaList.userId, value: count(mangaList.mediaId) })
            .from(mangaList)
            .innerJoin(manga, eq(mangaList.mediaId, manga.id))
            .where(and(
                eq(mangaList.status, Status.COMPLETED),
                isNotNull(manga.volumes),
                gte(manga.volumes, 30),
                queries.userFilter(userId),
            ))
            .groupBy(mangaList.userId)
            .all();
    };

    const classicManga: AchievementCalculation = (userId) => {
        return getDbClient()
            .select({ userId: mangaList.userId, value: count(mangaList.mediaId) })
            .from(mangaList)
            .innerJoin(manga, eq(mangaList.mediaId, manga.id))
            .where(and(
                eq(mangaList.status, Status.COMPLETED),
                isNotNull(manga.releaseDate),
                ne(manga.releaseDate, ""),
                lt(manga.releaseDate, "2000-01-01"),
                queries.userFilter(userId),
            ))
            .groupBy(mangaList.userId)
            .all();
    };

    const decadeSpanManga: AchievementCalculation = (userId) => {
        const spanExpr = sql<number>`CAST(substr(${manga.endDate}, 1, 4) AS INTEGER) - CAST(substr(${manga.releaseDate}, 1, 4) AS INTEGER)`;
        const rows = getDbClient()
            .select({
                userId: mangaList.userId,
                label: manga.name,
            })
            .from(mangaList)
            .innerJoin(manga, eq(mangaList.mediaId, manga.id))
            .where(and(
                eq(mangaList.status, Status.COMPLETED),
                sql`substr(${manga.releaseDate}, 1, 4) GLOB '[12][0-9][0-9][0-9]'`,
                sql`substr(${manga.endDate}, 1, 4) GLOB '[12][0-9][0-9][0-9]'`,
                sql`${spanExpr} >= 10`,
                queries.userFilter(userId),
            ))
            .orderBy(desc(spanExpr), asc(manga.name))
            .all();

        return summarizeLabeledRows(rows);
    };

    const authors: AchievementCalculation = (userId) => {
        const rows = getDbClient()
            .select({
                userId: mangaList.userId,
                label: mangaAuthors.name,
                count: count(mangaList.mediaId),
            })
            .from(mangaList)
            .innerJoin(mangaAuthors, eq(mangaList.mediaId, mangaAuthors.mediaId))
            .where(and(eq(mangaList.status, Status.COMPLETED), queries.userFilter(userId)))
            .groupBy(mangaList.userId, mangaAuthors.name)
            .all();

        return pickTopPerUser(rows);
    };

    const chaptersRead: AchievementCalculation = (userId) => {
        return getDbClient()
            .select({
                userId: mangaList.userId,
                value: sql<number>`COALESCE(SUM(${mangaList.total}), 0)`,
            })
            .from(mangaList)
            .where(queries.userFilter(userId))
            .groupBy(mangaList.userId)
            .all();
    };

    return defineAchievementCatalog({
        category: AchievementCategory.MANGA,
        mediaType: identity.mediaType,
        entries: {
            manga_first: {
                name: "First Volume",
                description: "Complete your first manga. Right to left feels natural now.",
                icon: "scroll",
                shape: "circle",
                pattern: "rings",
                target: 1,
                triggers: ["status"],
                calculate: completedManga,
            },
            manga_10: {
                name: "Panel Regular",
                description: "Complete 10 manga. Your reading speed has officially leveled up.",
                icon: "open-book",
                shape: "circle",
                pattern: "rings",
                target: 10,
                triggers: ["status"],
                calculate: completedManga,
            },
            manga_25: {
                name: "Finish Line Hero",
                description: "Complete 25 manga. More commitment than most real-life hobbies.",
                icon: "book-pile",
                shape: "octagon",
                pattern: "rays",
                target: 25,
                triggers: ["status"],
                calculate: completedManga,
            },
            manga_100: {
                name: "Mangaka's Muse",
                description: "Complete 100 manga series from first chapter to epilogue.",
                icon: "crown",
                shape: "shield",
                pattern: "rays",
                target: 100,
                triggers: ["status"],
                calculate: completedManga,
            },
            manga_author_3: {
                name: "Career Follower",
                description: "Complete 3 manga by the same author. Following their entire bibliography.",
                icon: "quill",
                shape: "hex",
                pattern: "rays",
                target: 3,
                triggers: ["status"],
                calculate: authors,
            },
            manga_chapters_1000: {
                name: "Page Turner Pro",
                description: "Read 1,000 manga chapters across your library.",
                icon: "open-book",
                shape: "octagon",
                pattern: "rings",
                target: 1000,
                triggers: ["progress", "status", "redo"],
                calculate: chaptersRead,
            },
            manga_chapters_10000: {
                name: "Ten Thousand Chapters",
                description: "Read 10,000 manga chapters across your library. Endless panels conquered.",
                icon: "laurel-crown",
                shape: "shield",
                pattern: "rays",
                target: 10000,
                triggers: ["progress", "status", "redo"],
                calculate: chaptersRead,
            },
            manga_short_5: {
                name: "Short & Sweet",
                description: "Complete 5 manga with 5 or fewer volumes. Good things come in compact runs.",
                icon: "stopwatch",
                shape: "circle",
                pattern: "rings",
                target: 5,
                triggers: ["status"],
                calculate: shortManga,
            },
            manga_long_2: {
                name: "Marathon Masochist",
                description: "Complete 2 manga with 30+ volumes. Who needs sleep when there are arcs to finish?",
                icon: "hourglass",
                shape: "octagon",
                pattern: "rays",
                target: 2,
                triggers: ["status"],
                calculate: longManga,
            },
            manga_classic_5: {
                name: "Golden Age of Manga",
                description: "Complete 5 manga whose serialization began before 2000.",
                icon: "dragon",
                shape: "octagon",
                pattern: "rays",
                target: 5,
                triggers: ["status"],
                calculate: classicManga,
            },
            manga_decade_span_1: {
                name: "Decade-Long Serialization",
                description: "Complete a manga whose original serialization spanned 10 or more years.",
                icon: "calendar",
                shape: "hex",
                pattern: "rings",
                target: 1,
                triggers: ["status"],
                calculate: decadeSpanManga,
            },
            manga_genres_6: {
                name: "Genre Collector",
                description: "Complete manga across 6 different genres, from quiet slice-of-life to epic battles.",
                icon: "katana",
                shape: "hex",
                pattern: "dots",
                target: 6,
                triggers: ["status"],
                calculate: queries.countDistinctGenres(),
            },
        },
    });
};
