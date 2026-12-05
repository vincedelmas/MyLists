import {getDbClient} from "@/lib/server/database/async-storage";
import {AchievementCategory, MediaType, Status} from "@/lib/utils/enums";
import {and, count, countDistinct, eq, isNotNull, notInArray, sql} from "drizzle-orm";
import {AnimeServerDefinition} from "@/lib/media-definitions/tv/anime/anime.definition.server";
import {SeriesServerDefinition} from "@/lib/media-definitions/tv/series/series.definition.server";
import {createAchievementQueries, memoizeEvaluation} from "@/lib/server/domain/media/base/achievements-queries";
import {AchievementCalculation, AchievementEvaluationScope, defineAchievementCatalog} from "@/lib/server/domain/achievements/achievement-catalog";


type TvDefinition = AnimeServerDefinition | SeriesServerDefinition;


export const createTvAchievementCatalog = (definition: TvDefinition) => {
    const { identity, repository } = definition;
    const { mediaTable, listTable, networkTable, seasonStateTable } = repository.tables;
    const queries = createAchievementQueries(repository);
    const isAnime = identity.mediaType === MediaType.ANIME;
    const statsMemoKey = Symbol(`${identity.mediaType}CompletedStats`);

    const shortEpisodeCap = isAnime ? 13 : 8;
    const multiSeasonMin = isAnime ? 3 : 5;

    const getCompletedStats = (userId?: number, scope?: AchievementEvaluationScope) => {
        return memoizeEvaluation(scope, statsMemoKey, () => {
            return getDbClient()
                .select({
                    userId: listTable.userId,
                    completed: count(listTable.mediaId),
                    shortCount: sql<number>`COALESCE(SUM(CASE WHEN ${mediaTable.totalEpisodes} > 0 AND ${mediaTable.totalEpisodes} <= ${shortEpisodeCap} THEN 1 ELSE 0 END), 0)`,
                    longCount: sql<number>`COALESCE(SUM(CASE WHEN ${mediaTable.totalEpisodes} >= 150 THEN 1 ELSE 0 END), 0)`,
                    multiSeasonCount: sql<number>`COALESCE(SUM(CASE WHEN ${mediaTable.totalSeasons} >= ${multiSeasonMin} THEN 1 ELSE 0 END), 0)`,
                    retroCount: sql<number>`COALESCE(SUM(CASE WHEN ${mediaTable.releaseDate} GLOB '[12][0-9][0-9][0-9]*' AND ${mediaTable.releaseDate} < '2000' THEN 1 ELSE 0 END), 0)`,
                    countryCount: sql<number>`COUNT(DISTINCT NULLIF(${mediaTable.originCountry}, ''))`,
                })
                .from(listTable)
                .innerJoin(mediaTable, eq(listTable.mediaId, mediaTable.id))
                .where(and(eq(listTable.status, Status.COMPLETED), queries.userFilter(userId)))
                .groupBy(listTable.userId)
                .all();
        });
    };

    const pickStat = (field: "completed" | "shortCount" | "longCount" | "multiSeasonCount" | "retroCount" | "countryCount"): AchievementCalculation =>
        (userId, scope) => getCompletedStats(userId, scope).map((row) => ({ userId: row.userId, value: row[field] }));

    const completedShows = pickStat("completed");

    const networks: AchievementCalculation = (userId, scope) => {
        return getDbClient()
            .select({ userId: listTable.userId, value: countDistinct(networkTable.name) })
            .from(listTable)
            .innerJoin(networkTable, eq(listTable.mediaId, networkTable.mediaId))
            .where(and(notInArray(listTable.status, [Status.DROPPED, Status.PLANNED, Status.RANDOM]), queries.userFilter(userId, scope)))
            .groupBy(listTable.userId)
            .all();
    };

    const seasonRatings: AchievementCalculation = (userId, scope) => {
        return getDbClient()
            .select({ userId: listTable.userId, value: count(seasonStateTable.season) })
            .from(listTable)
            .innerJoin(seasonStateTable, eq(seasonStateTable.listId, listTable.id))
            .where(and(isNotNull(seasonStateTable.rating), queries.userFilter(userId, scope)))
            .groupBy(listTable.userId)
            .all();
    };

    const episodesWatched: AchievementCalculation = (userId, scope) => {
        return getDbClient()
            .select({
                userId: listTable.userId,
                value: sql<number>`COALESCE(SUM(${listTable.total}), 0)`,
            })
            .from(listTable)
            .where(queries.userFilter(userId, scope))
            .groupBy(listTable.userId)
            .all();
    };

    if (isAnime) {
        return defineAchievementCatalog({
            category: AchievementCategory.ANIME,
            mediaType: identity.mediaType,
            entries: {
                anime_first: {
                    name: "Isekai'd",
                    description: "Complete your first anime. Welcome to the rabbit hole.",
                    icon: "bridge",
                    shape: "circle",
                    pattern: "rings",
                    target: 1,
                    triggers: ["completed"],
                    calculate: completedShows,
                },
                anime_10: {
                    name: "Subbed & Hooked",
                    description: "Complete 10 anime. You've already got strong opinions on opening themes.",
                    icon: "katana",
                    shape: "circle",
                    pattern: "rings",
                    target: 10,
                    triggers: ["completed"],
                    calculate: completedShows,
                },
                anime_30: {
                    name: "Binge No Jutsu",
                    description: "Complete 30 anime, because who needs sleep when there's just one more episode?",
                    icon: "ninja",
                    shape: "octagon",
                    pattern: "rays",
                    target: 30,
                    triggers: ["completed"],
                    calculate: completedShows,
                },
                anime_120: {
                    name: "Anime Sensei",
                    description: "Complete 120 anime. You can recognize an opening theme in 0.4 seconds.",
                    icon: "crown",
                    shape: "shield",
                    pattern: "rays",
                    target: 120,
                    triggers: ["completed"],
                    calculate: completedShows,
                },
                anime_short_12: {
                    name: "One-Cour Wonder",
                    description: "Complete 12 anime with 13 or fewer episodes. Still praying for season 2.",
                    icon: "stopwatch",
                    shape: "circle",
                    pattern: "rings",
                    target: 12,
                    triggers: ["completed"],
                    calculate: pickStat("shortCount"),
                },
                anime_long_3: {
                    name: "Filler Arc Survivor",
                    description: "Complete 3 anime with 150+ episodes. You survived 50 flashbacks and 20 beach episodes.",
                    icon: "hourglass",
                    shape: "octagon",
                    pattern: "rays",
                    target: 3,
                    triggers: ["completed"],
                    calculate: pickStat("longCount"),
                },
                anime_multiseason_5: {
                    name: "Beyond Season One",
                    description: "Complete 5 anime with 3 or more seasons. Proof that sequels actually happen.",
                    icon: "stack",
                    shape: "hex",
                    pattern: "rings",
                    target: 5,
                    triggers: ["completed"],
                    calculate: pickStat("multiSeasonCount"),
                },
                anime_retro_5: {
                    name: "90s Nostalgia",
                    description: "Complete 5 anime originally released before 2000. Cel animation supremacy.",
                    icon: "film-strip",
                    shape: "octagon",
                    pattern: "rays",
                    target: 5,
                    triggers: ["completed"],
                    calculate: pickStat("retroCount"),
                },
                anime_genres_15: {
                    name: "Seasonal Explorer",
                    description: "Complete anime across 15 different genres. From slice-of-life to mecha and beyond.",
                    icon: "punch",
                    shape: "hex",
                    pattern: "rays",
                    target: 15,
                    triggers: ["completed"],
                    calculate: queries.countDistinctGenres(),
                },
                anime_season_rated_15: {
                    name: "Arc Appraiser",
                    description: "Rate 15 individual anime seasons. Every arc judged on its own merits.",
                    icon: "stars",
                    shape: "circle",
                    pattern: "dots",
                    target: 15,
                    triggers: ["rating"],
                    calculate: seasonRatings,
                },
                anime_episodes_1000: {
                    name: "One Thousand Episodes",
                    description: "Watch 1,000 anime episodes across your library.",
                    icon: "katana",
                    shape: "octagon",
                    pattern: "rings",
                    target: 1000,
                    triggers: ["progress", "completed", "redo"],
                    calculate: episodesWatched,
                },
                anime_episodes_5000: {
                    name: "Grand Otaku",
                    description: "Watch 5,000 anime episodes across your library. Fluent in subtitled hype.",
                    icon: "laurel-crown",
                    shape: "shield",
                    pattern: "rays",
                    target: 5000,
                    triggers: ["progress", "completed", "redo"],
                    calculate: episodesWatched,
                },
            },
        });
    }

    return defineAchievementCatalog({
        category: AchievementCategory.SERIES,
        mediaType: identity.mediaType,
        entries: {
            series_first: {
                name: "Pilot Episode",
                description: "Complete your first TV series from pilot to finale.",
                icon: "tv",
                shape: "circle",
                pattern: "rings",
                target: 1,
                triggers: ["completed"],
                calculate: completedShows,
            },
            series_10: {
                name: "Seasoned Viewer",
                description: "Complete 10 TV series. Just one more episode is officially a lifestyle.",
                icon: "video-camera",
                shape: "circle",
                pattern: "rings",
                target: 10,
                triggers: ["completed"],
                calculate: completedShows,
            },
            series_25: {
                name: "Binge Watcher",
                description: "Complete 25 series. 'Are you still watching?' is practically a personal insult.",
                icon: "video-camera",
                shape: "octagon",
                pattern: "rays",
                target: 25,
                triggers: ["completed"],
                calculate: completedShows,
            },
            series_100: {
                name: "Couch Potato Supreme",
                description: "Complete 100 series. Finishing what you started is a true feat.",
                icon: "crown",
                shape: "shield",
                pattern: "rays",
                target: 100,
                triggers: ["completed"],
                calculate: completedShows,
            },
            series_short_10: {
                name: "Miniseries Connoisseur",
                description: "Complete 10 limited series with 8 or fewer episodes. Tight storytelling wins.",
                icon: "stopwatch",
                shape: "circle",
                pattern: "rings",
                target: 10,
                triggers: ["completed"],
                calculate: pickStat("shortCount"),
            },
            series_long_3: {
                name: "Marathon Maverick",
                description: "Complete 3 series with 150+ episodes. True commitment to the long haul.",
                icon: "hourglass",
                shape: "octagon",
                pattern: "rays",
                target: 3,
                triggers: ["completed"],
                calculate: pickStat("longCount"),
            },
            series_multiseason_5: {
                name: "Long-Haul Loyalist",
                description: "Complete 5 TV series with 5 or more seasons. Committed through every cliffhanger.",
                icon: "stack",
                shape: "octagon",
                pattern: "rings",
                target: 5,
                triggers: ["completed"],
                calculate: pickStat("multiSeasonCount"),
            },
            series_countries_5: {
                name: "Passport Stamped",
                description: "Complete TV series from 5 different origin countries.",
                icon: "passport",
                shape: "hex",
                pattern: "rings",
                target: 5,
                triggers: ["completed"],
                calculate: pickStat("countryCount"),
            },
            series_networks_20: {
                name: "Channel Surfer",
                description: "Watch series from 20 different networks. Mastering the remote like a pro.",
                icon: "radio-tower",
                shape: "hex",
                pattern: "rings",
                target: 20,
                triggers: ["completed", "active-status"],
                calculate: networks,
            },
            series_genres_8: {
                name: "Prime Time Variety",
                description: "Complete TV series across 8 different genres. Every slot on the schedule covered.",
                icon: "sparkles",
                shape: "hex",
                pattern: "dots",
                target: 8,
                triggers: ["completed"],
                calculate: queries.countDistinctGenres(),
            },
            series_season_rated_15: {
                name: "Season-by-Season Critic",
                description: "Rate 15 individual seasons across your TV series.",
                icon: "stars",
                shape: "circle",
                pattern: "dots",
                target: 15,
                triggers: ["rating"],
                calculate: seasonRatings,
            },
            series_episodes_1000: {
                name: "Remote Control Royalty",
                description: "Watch 1,000 TV series episodes across your library.",
                icon: "tv",
                shape: "octagon",
                pattern: "rings",
                target: 1000,
                triggers: ["progress", "completed", "redo"],
                calculate: episodesWatched,
            },
            series_episodes_5000: {
                name: "Television Historian",
                description: "Watch 5,000 TV series episodes across your library. Peak television conquered.",
                icon: "tv-remote",
                shape: "shield",
                pattern: "rays",
                target: 5000,
                triggers: ["progress", "completed", "redo"],
                calculate: episodesWatched,
            },
        },
    });
};
