import {AchievementCategory, Status} from "@/lib/utils/enums";
import {getDbClient} from "@/lib/server/database/async-storage";
import {and, asc, count, desc, eq, sql} from "drizzle-orm";
import {manga, mangaAuthors, mangaList} from "@/lib/server/database/schema";
import {MangaServerDefinition} from "@/lib/media-definitions/manga/manga.definition.server";
import {createAchievementQueries, memoizeEvaluation} from "@/lib/server/domain/media/base/achievements-queries";
import {AchievementCalculation, AchievementEvaluationScope, defineAchievementCatalog} from "@/lib/server/domain/achievements/achievement-catalog";


const MANGA_STATS_MEMO_KEY = Symbol("mangaCompletedStats");


export const createMangaAchievementCatalog = (definition: MangaServerDefinition) => {
    const { identity, repository } = definition;
    const queries = createAchievementQueries(repository);

    const getCompletedStats = (userId?: number, scope?: AchievementEvaluationScope) => {
        return memoizeEvaluation(scope, MANGA_STATS_MEMO_KEY, () => {
            return getDbClient()
                .select({
                    userId: mangaList.userId,
                    completed: count(mangaList.mediaId),
                    shortCount: sql<number>`COALESCE(SUM(CASE WHEN ${manga.volumes} > 0 AND ${manga.volumes} <= 5 THEN 1 ELSE 0 END), 0)`,
                    longCount: sql<number>`COALESCE(SUM(CASE WHEN ${manga.volumes} >= 30 THEN 1 ELSE 0 END), 0)`,
                    classicCount: sql<number>`COALESCE(SUM(CASE WHEN ${manga.releaseDate} GLOB '[12][0-9][0-9][0-9]*' AND ${manga.releaseDate} < '2000' THEN 1 ELSE 0 END), 0)`,
                })
                .from(mangaList)
                .innerJoin(manga, eq(mangaList.mediaId, manga.id))
                .where(and(eq(mangaList.status, Status.COMPLETED), queries.userFilter(userId)))
                .groupBy(mangaList.userId)
                .all();
        });
    };

    const pickStat = (field: "completed" | "shortCount" | "longCount" | "classicCount"): AchievementCalculation =>
        (userId, scope) => getCompletedStats(userId, scope).map((row) => ({ userId: row.userId, value: row[field] }));

    const completedManga = pickStat("completed");

    const spanExpr = sql<number>`CAST(substr(${manga.endDate}, 1, 4) AS INTEGER) - CAST(substr(${manga.releaseDate}, 1, 4) AS INTEGER)`;
    const decadeSpanManga = queries.firstLabeledMatch({
        conditions: [
            eq(mangaList.status, Status.COMPLETED),
            sql`substr(${manga.releaseDate}, 1, 4) GLOB '[12][0-9][0-9][0-9]'`,
            sql`substr(${manga.endDate}, 1, 4) GLOB '[12][0-9][0-9][0-9]'`,
            sql`${spanExpr} >= 10`,
        ],
        orderBy: [desc(spanExpr), asc(manga.name)],
    });

    const authors = queries.topEntityCount({ entityTable: mangaAuthors });
    const chaptersRead = queries.sumListColumn(mangaList.total);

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
                triggers: ["completed"],
                calculate: completedManga,
            },
            manga_10: {
                name: "Panel Regular",
                description: "Complete 10 manga. Your reading speed has officially leveled up.",
                icon: "open-book",
                shape: "circle",
                pattern: "rings",
                target: 10,
                triggers: ["completed"],
                calculate: completedManga,
            },
            manga_25: {
                name: "Finish Line Hero",
                description: "Complete 25 manga. More commitment than most real-life hobbies.",
                icon: "book-pile",
                shape: "octagon",
                pattern: "rays",
                target: 25,
                triggers: ["completed"],
                calculate: completedManga,
            },
            manga_100: {
                name: "Mangaka's Muse",
                description: "Complete 100 manga series from first chapter to epilogue.",
                icon: "crown",
                shape: "shield",
                pattern: "rays",
                target: 100,
                triggers: ["completed"],
                calculate: completedManga,
            },
            manga_author_3: {
                name: "Career Follower",
                description: "Complete 3 manga by the same author. Following their entire bibliography.",
                icon: "quill",
                shape: "hex",
                pattern: "rays",
                target: 3,
                triggers: ["completed"],
                calculate: authors,
            },
            manga_chapters_1000: {
                name: "Page Turner Pro",
                description: "Read 1,000 manga chapters across your library.",
                icon: "open-book",
                shape: "octagon",
                pattern: "rings",
                target: 1000,
                triggers: ["progress", "completed", "redo"],
                calculate: chaptersRead,
            },
            manga_chapters_10000: {
                name: "Ten Thousand Chapters",
                description: "Read 10,000 manga chapters across your library. Endless panels conquered.",
                icon: "laurel-crown",
                shape: "shield",
                pattern: "rays",
                target: 10000,
                triggers: ["progress", "completed", "redo"],
                calculate: chaptersRead,
            },
            manga_short_5: {
                name: "Short & Sweet",
                description: "Complete 5 manga with 5 or fewer volumes. Good things come in compact runs.",
                icon: "stopwatch",
                shape: "circle",
                pattern: "rings",
                target: 5,
                triggers: ["completed"],
                calculate: pickStat("shortCount"),
            },
            manga_long_2: {
                name: "Marathon Masochist",
                description: "Complete 2 manga with 30+ volumes. Who needs sleep when there are arcs to finish?",
                icon: "hourglass",
                shape: "octagon",
                pattern: "rays",
                target: 2,
                triggers: ["completed"],
                calculate: pickStat("longCount"),
            },
            manga_classic_5: {
                name: "Golden Age of Manga",
                description: "Complete 5 manga whose serialization began before 2000.",
                icon: "dragon",
                shape: "octagon",
                pattern: "rays",
                target: 5,
                triggers: ["completed"],
                calculate: pickStat("classicCount"),
            },
            manga_decade_span_1: {
                name: "Decade-Long Serialization",
                description: "Complete a manga whose original serialization spanned 10 or more years.",
                icon: "calendar",
                shape: "hex",
                pattern: "rings",
                target: 1,
                triggers: ["completed"],
                calculate: decadeSpanManga,
            },
            manga_genres_6: {
                name: "Genre Collector",
                description: "Complete manga across 6 different genres, from quiet slice-of-life to epic battles.",
                icon: "katana",
                shape: "hex",
                pattern: "dots",
                target: 6,
                triggers: ["completed"],
                calculate: queries.countDistinctGenres(),
            },
        },
    });
};
