import {getDbClient} from "@/lib/server/database/async-storage";
import {ALL_MEDIA_TYPES} from "@/lib/media-definitions/definition.registry";
import type {BaseMediaTables} from "@/lib/media-definitions/base/media.definition.server";
import {booksServerDefinition} from "@/lib/media-definitions/books/book.definition.server";
import {mangaServerDefinition} from "@/lib/media-definitions/manga/manga.definition.server";
import {getServerMediaDefinition} from "@/lib/media-definitions/definition.registry.server";
import {animeServerDefinition} from "@/lib/media-definitions/tv/anime/anime.definition.server";
import {seriesServerDefinition} from "@/lib/media-definitions/tv/series/series.definition.server";
import {memoizeEvaluation, summarizeLabeledRows} from "@/lib/server/domain/media/base/achievements-queries";
import {AchievementCategory, MediaType, PrivacyType, SocialState, Status, UpdateType} from "@/lib/utils/enums";
import {and, asc, count, countDistinct, desc, eq, gt, gte, inArray, lte, max, ne, notInArray, or, SQL, sql} from "drizzle-orm";
import {AchievementCalculation, AchievementCatalog, AchievementEvaluationScope, defineAchievementCatalog} from "@/lib/server/domain/achievements/achievement-catalog";
import {
    collectionItems,
    collectionLikes,
    collections,
    dailyMediadle,
    dynamicLists,
    featureRequests,
    featureVotes,
    followers,
    games,
    gamesList,
    mediadleStats,
    mediaTags,
    movies,
    user,
    userMediaMonthlyActivity,
    userMediadleProgress,
    userMediaSettings,
    userMediaUpdate,
    whichCameFirstRounds,
    whichCameFirstRuns,
} from "@/lib/server/database/schema";


const VETERAN_MIN_UPDATES_PER_YEAR = 12;
const GAMES_HLTB_SECRETS_MEMO_KEY = Symbol("gamesHltbSecrets");
const ACTIVE_MEDIA_TYPES_MEMO_KEY = Symbol("userActiveMediaTypes");
const USER_MEDIA_SETTINGS_MEMO_KEY = Symbol("userMediaSettingsSummary");
const REDO_MEDIA_TYPES = ALL_MEDIA_TYPES.filter((mt) => Boolean(getServerMediaDefinition(mt).repository.tables.listTable.redo));

export const WCF_PHOTO_FINISH_MAX_DAYS = 180;


const getMediaTitleExpr = (mediaTable: BaseMediaTables["mediaTable"], listTable: BaseMediaTables["listTable"]) => {
    return listTable.customTitle
        ? sql`COALESCE(NULLIF(trim(${listTable.customTitle}), ''), ${mediaTable.name})`
        : sql`${mediaTable.name}`;
};


const getMediaReleaseDateExpr = (mediaTable: BaseMediaTables["mediaTable"], listTable: BaseMediaTables["listTable"]) => {
    return listTable.customReleaseDate
        ? sql`COALESCE(NULLIF(trim(${listTable.customReleaseDate}), ''), NULLIF(trim(${mediaTable.releaseDate}), ''))`
        : sql`${mediaTable.releaseDate}`;
};


type ActiveMediaBranchFilter = (tables: BaseMediaTables) => SQL;


const buildUserExclusionClause = (column: BaseMediaTables["listTable"]["userId"], userId?: number, excludeUserIds?: ReadonlySet<number>): SQL => {
    if (userId !== undefined) return sql`AND ${column} = ${userId}`;

    if (excludeUserIds && excludeUserIds.size > 0 && excludeUserIds.size <= 3000) {
        return sql`AND ${notInArray(column, [...excludeUserIds])}`;
    }

    return sql``;
};


const buildActiveMediaBranch = (
    mediaType: MediaType,
    userId?: number,
    mediaId?: number,
    branchFilter?: ActiveMediaBranchFilter,
    excludeUserIds?: ReadonlySet<number>,
): SQL => {
    const tables = getServerMediaDefinition(mediaType).repository.tables;

    const { mediaTable, listTable } = tables;
    const userClause = buildUserExclusionClause(listTable.userId, userId, excludeUserIds);

    const extraClause = branchFilter ? branchFilter(tables) : sql``;
    const redoExpr = listTable.redo ? sql`${listTable.redo}` : sql`0`;
    const mediaClause = mediaId !== undefined ? sql`AND ${listTable.mediaId} = ${mediaId}` : sql``;

    return sql`
        SELECT ${listTable.userId} AS user_id,
               ${mediaType} AS media_type,
               ${listTable.mediaId} AS media_id,
               ${getMediaTitleExpr(mediaTable, listTable)} AS title,
               ${getMediaReleaseDateExpr(mediaTable, listTable)} AS release_date,
               ${listTable.status} AS status,
               ${listTable.rating} AS rating,
               ${listTable.favorite} AS favorite,
               ${redoExpr} AS redo,
               ${listTable.comment} AS comment,
               ${listTable.customCover} AS custom_cover,
               ${listTable.addedAt} AS added_at,
               ${listTable.lastUpdated} AS last_updated
        FROM ${listTable}
        INNER JOIN ${mediaTable} ON ${mediaTable.id} = ${listTable.mediaId}
        WHERE 1 = 1 ${userClause} ${mediaClause} ${extraClause}
    `;
};


const getUserActiveMediaTypes = (userId: number, scope?: AchievementEvaluationScope): readonly MediaType[] => {
    if (scope?.activeMediaTypes) return scope.activeMediaTypes;

    return memoizeEvaluation(scope, ACTIVE_MEDIA_TYPES_MEMO_KEY, () => {
        return getDbClient()
            .select({ mediaType: userMediaSettings.mediaType })
            .from(userMediaSettings)
            .where(and(eq(userMediaSettings.userId, userId), eq(userMediaSettings.active, true)))
            .all()
            .map((row) => row.mediaType);
    });
};


const resolveTargetMediaTypes = (eligible: readonly MediaType[], userId?: number, scope?: AchievementEvaluationScope): readonly MediaType[] => {
    const allowed = userId !== undefined
        ? eligible.filter((mt) => getUserActiveMediaTypes(userId, scope).includes(mt))
        : eligible;

    if (scope?.mediaType) {
        return allowed.includes(scope.mediaType) ? [scope.mediaType] : [];
    }

    return allowed;
};


const buildActiveMediaSource = (userId?: number, scope?: AchievementEvaluationScope, branchFilter?: ActiveMediaBranchFilter): SQL | null => {
    const mediaTypes = resolveTargetMediaTypes(ALL_MEDIA_TYPES, userId, scope);
    if (mediaTypes.length === 0) return null;

    const union = sql.join(
        mediaTypes.map((mt) => buildActiveMediaBranch(mt, userId, scope?.mediaId, branchFilter, scope?.excludeUserIds)),
        sql` UNION ALL `,
    );

    if (userId !== undefined) return union;

    return sql`
        SELECT raw.*
        FROM (${union}) AS raw
        INNER JOIN user_media_settings ums
            ON ums.user_id = raw.user_id
           AND ums.media_type = raw.media_type
           AND ums.active = 1
    `;
};


const finishSingleTargetSecret = (rows: { userId: number; label: string | null }[], userId?: number, scope?: AchievementEvaluationScope) => {
    if (userId !== undefined) {
        const first = rows[0];
        if (first) return [{ userId: first.userId, value: 1, label: first.label }];

        return scope?.mediaId !== undefined ? [{ userId, value: 0, monotonic: true }] : [];
    }

    return summarizeLabeledRows(rows);
};


export const createAppAchievementCatalogs = (): AchievementCatalog[] => {
    const getUserMediaSettingsSummary = (userId?: number, scope?: AchievementEvaluationScope) => {
        return memoizeEvaluation(scope, USER_MEDIA_SETTINGS_MEMO_KEY, () => {
            const plannedExpr = sql`CAST(COALESCE(json_extract(${userMediaSettings.statusCounts}, '$.Planned'), 0) AS INTEGER)`;
            const droppedExpr = sql`CAST(COALESCE(json_extract(${userMediaSettings.statusCounts}, '$.Dropped'), 0) AS INTEGER)`;
            const completedExpr = sql`CAST(COALESCE(json_extract(${userMediaSettings.statusCounts}, '$.Completed'), 0) AS INTEGER)`;

            return getDbClient()
                .select({
                    userId: userMediaSettings.userId,
                    planned: sql<number>`COALESCE(SUM(${plannedExpr}), 0)`,
                    dropped: sql<number>`COALESCE(SUM(${droppedExpr}), 0)`,
                    completed: sql<number>`COALESCE(SUM(${completedExpr}), 0)`,
                    redo: sql<number>`COALESCE(SUM(${userMediaSettings.totalRedo}), 0)`,
                    rated: sql<number>`COALESCE(SUM(${userMediaSettings.entriesRated}), 0)`,
                    hours: sql<number>`COALESCE(SUM(${userMediaSettings.timeSpent}), 0) / 60.0`,
                    commented: sql<number>`COALESCE(SUM(${userMediaSettings.entriesCommented}), 0)`,
                    favorites: sql<number>`COALESCE(SUM(${userMediaSettings.entriesFavorites}), 0)`,
                    polymath: sql<number>`COALESCE(SUM(CASE WHEN ${completedExpr} >= 1 THEN 1 ELSE 0 END), 0)`,
                }).from(userMediaSettings)
                .where(and(
                    eq(userMediaSettings.active, true),
                    userId !== undefined ? eq(userMediaSettings.userId, userId) : undefined,
                )).groupBy(userMediaSettings.userId)
                .all();
        });
    };

    const pickSettingsStat = (field: "polymath" | "completed" | "rated" | "commented" | "favorites" | "redo" | "hours"): AchievementCalculation => {
        return (userId, scope) => {
            return getUserMediaSettingsSummary(userId, scope).map(row => ({ userId: row.userId, value: row[field] }));
        }
    }

    // --- General / Cross-Media ------------------------------------------------

    const totalRedo = pickSettingsStat("redo");
    const totalRated = pickSettingsStat("rated");
    const totalHours = pickSettingsStat("hours");
    const polymath = pickSettingsStat("polymath");
    const totalCompleted = pickSettingsStat("completed");
    const totalCommented = pickSettingsStat("commented");
    const totalFavorites = pickSettingsStat("favorites");

    const veteranMembership: AchievementCalculation = (userId, scope) => {
        const excluded = userId === undefined ? scope?.excludeUserIds : undefined;
        return getDbClient()
            .select({
                userId: user.id,
                value: sql<number>`CASE WHEN
                    SUM(CASE WHEN ${userMediaUpdate.timestamp} >= datetime('now', '-1 year') THEN 1 ELSE 0 END) >= ${VETERAN_MIN_UPDATES_PER_YEAR}
                    AND SUM(CASE WHEN ${userMediaUpdate.timestamp} < datetime('now', '-1 year') THEN 1 ELSE 0 END) >= ${VETERAN_MIN_UPDATES_PER_YEAR}
                    THEN 1 ELSE 0 END`,
            }).from(user)
            .innerJoin(userMediaSettings, and(
                eq(userMediaSettings.userId, user.id),
                eq(userMediaSettings.active, true),
            )).leftJoin(userMediaUpdate, and(
                eq(userMediaUpdate.userId, user.id),
                eq(userMediaUpdate.mediaType, userMediaSettings.mediaType),
                gte(userMediaUpdate.timestamp, sql`datetime('now', '-2 years')`),
                lte(userMediaUpdate.timestamp, sql`datetime('now')`),
            )).where(and(
                sql`datetime(${user.createdAt}, '+2 years') <= datetime('now')`,
                userId !== undefined ? eq(user.id, userId) : undefined,
                excluded && excluded.size > 0 && excluded.size <= 5000 ? notInArray(user.id, [...excluded]) : undefined,
            ))
            .groupBy(user.id)
            .all();
    };

    const activeMonths: AchievementCalculation = (userId) => {
        return getDbClient()
            .select({
                userId: userMediaMonthlyActivity.userId,
                value: countDistinct(userMediaMonthlyActivity.monthBucket),
            }).from(userMediaMonthlyActivity)
            .innerJoin(userMediaSettings, and(
                eq(userMediaSettings.userId, userMediaMonthlyActivity.userId),
                eq(userMediaSettings.mediaType, userMediaMonthlyActivity.mediaType),
                eq(userMediaSettings.active, true),
            )).where(and(
                eq(userMediaMonthlyActivity.hidden, false),
                or(
                    sql`${userMediaMonthlyActivity.progressGained} > 0`,
                    sql`${userMediaMonthlyActivity.redoGained} > 0`,
                    eq(userMediaMonthlyActivity.hadCompletion, true),
                ),
                userId !== undefined ? eq(userMediaMonthlyActivity.userId, userId) : undefined,
            )).groupBy(userMediaMonthlyActivity.userId)
            .all();
    };

    const fullHouseMonth: AchievementCalculation = (userId) => {
        const monthlyDistinct = getDbClient()
            .select({
                userId: userMediaMonthlyActivity.userId,
                monthBucket: userMediaMonthlyActivity.monthBucket,
                mediaCount: countDistinct(userMediaMonthlyActivity.mediaType).as("media_count"),
            }).from(userMediaMonthlyActivity)
            .innerJoin(userMediaSettings, and(
                eq(userMediaSettings.userId, userMediaMonthlyActivity.userId),
                eq(userMediaSettings.mediaType, userMediaMonthlyActivity.mediaType),
                eq(userMediaSettings.active, true),
            )).where(and(
                eq(userMediaMonthlyActivity.hidden, false),
                eq(userMediaMonthlyActivity.hadCompletion, true),
                userId !== undefined ? eq(userMediaMonthlyActivity.userId, userId) : undefined,
            )).groupBy(userMediaMonthlyActivity.userId, userMediaMonthlyActivity.monthBucket)
            .as("monthly_distinct");

        return getDbClient()
            .select({
                userId: monthlyDistinct.userId,
                value: sql<number>`COALESCE(MAX(${monthlyDistinct.mediaCount}), 0)`,
            }).from(monthlyDistinct)
            .groupBy(monthlyDistinct.userId)
            .all();
    };

    const decadeHopper: AchievementCalculation = (userId, scope) => {
        const mediaTypes = userId !== undefined ? getUserActiveMediaTypes(userId, scope) : ALL_MEDIA_TYPES;
        if (mediaTypes.length === 0) return [];

        const branches = mediaTypes.map((mt) => {
            const { mediaTable, listTable } = getServerMediaDefinition(mt).repository.tables;

            const releaseDateExpr = getMediaReleaseDateExpr(mediaTable, listTable);
            const userClause = buildUserExclusionClause(listTable.userId, userId, scope?.excludeUserIds);

            return sql`
                SELECT ${listTable.userId} AS user_id, ${mt} AS media_type, ${releaseDateExpr} AS release_date
                FROM ${listTable}
                INNER JOIN ${mediaTable} ON ${mediaTable.id} = ${listTable.mediaId}
                WHERE ${listTable.status} = ${Status.COMPLETED}
                  AND ${releaseDateExpr} GLOB '[12][0-9][0-9][0-9]*'
                  ${userClause}
            `;
        });

        const activeJoin = userId !== undefined
            ? sql``
            : sql`INNER JOIN user_media_settings ums ON ums.user_id = raw.user_id AND ums.media_type = raw.media_type AND ums.active = 1`;

        return getDbClient()
            .all<{ userId: number; value: number }>(sql`
                SELECT
                    raw.user_id AS userId,
                    COUNT(DISTINCT (CAST(substr(raw.release_date, 1, 4) AS INTEGER) / 10)) AS value
                FROM (${sql.join(branches, sql` UNION ALL `)}) AS raw
                ${activeJoin}
                GROUP BY raw.user_id
            `);
    };

    const generalCatalog = defineAchievementCatalog({
        mediaType: null,
        category: AchievementCategory.GENERAL,
        entries: {
            general_polymath_3: {
                name: "Media Polymath",
                description: "Complete at least 1 title across 3 different media types.",
                icon: "compass",
                shape: "circle",
                pattern: "rings",
                target: 3,
                triggers: ["completed"],
                calculate: polymath,
            },
            general_completed_100: {
                name: "Century Club",
                description: "Complete 100 titles across all your active lists.",
                icon: "laurel-crown",
                shape: "octagon",
                pattern: "rays",
                target: 100,
                triggers: ["completed"],
                calculate: totalCompleted,
            },
            general_completed_500: {
                name: "Living Library",
                description: "Complete 500 titles across all your active lists.",
                icon: "bookshelf",
                shape: "octagon",
                pattern: "rays",
                target: 500,
                triggers: ["completed"],
                calculate: totalCompleted,
            },
            general_completed_1000: {
                name: "Grand Archivist",
                description: "Complete 1,000 titles across all your active lists. Legendary dedication.",
                icon: "diamond-trophy",
                shape: "shield",
                pattern: "rays",
                target: 1000,
                triggers: ["completed"],
                calculate: totalCompleted,
            },
            general_rated_100: {
                name: "Opinionated",
                description: "Rate 100 titles across all your active lists.",
                icon: "stars",
                shape: "circle",
                pattern: "dots",
                target: 100,
                triggers: ["rating"],
                calculate: totalRated,
            },
            general_rated_500: {
                name: "Master Critic",
                description: "Rate 500 titles across all your active lists. Every entry weighed and scored.",
                icon: "stars",
                shape: "shield",
                pattern: "rays",
                target: 500,
                triggers: ["rating"],
                calculate: totalRated,
            },
            general_commented_25: {
                name: "Armchair Reviewer",
                description: "Write comments or notes on 25 titles across your active lists.",
                icon: "chat",
                shape: "circle",
                pattern: "dots",
                target: 25,
                triggers: ["comment"],
                calculate: totalCommented,
            },
            general_commented_100: {
                name: "Essayist",
                description: "Write comments or notes on 100 titles. Your personal archive of hot takes.",
                icon: "scroll-quill",
                shape: "octagon",
                pattern: "rays",
                target: 100,
                triggers: ["comment"],
                calculate: totalCommented,
            },
            general_favorites_15: {
                name: "Hall of Favorites",
                description: "Mark 15 titles as favorites across your lists.",
                icon: "hearts",
                shape: "circle",
                pattern: "dots",
                target: 15,
                triggers: ["favorite"],
                calculate: totalFavorites,
            },
            general_redo_10: {
                name: "Comfort Rewatch",
                description: "Log 10 total rewatches, replays, or rereads. Some stories never get old.",
                icon: "cycle",
                shape: "hex",
                pattern: "rings",
                target: 10,
                triggers: ["redo"],
                calculate: totalRedo,
            },
            general_decades_6: {
                name: "Decade Hopper",
                description: "Complete titles released across 6 different decades.",
                icon: "calendar",
                shape: "hex",
                pattern: "rays",
                target: 6,
                triggers: ["completed", "book-details"],
                calculate: decadeHopper,
            },
            general_decades_8: {
                name: "Time Traveler",
                description: "Complete titles released across 8 different decades. Spanning generations.",
                icon: "hourglass",
                shape: "shield",
                pattern: "rays",
                target: 8,
                triggers: ["completed", "book-details"],
                calculate: decadeHopper,
            },
            general_active_months_6: {
                target: 6,
                icon: "flame",
                shape: "octagon",
                pattern: "rings",
                name: "Steady Habit",
                calculate: activeMonths,
                triggers: ["completed", "progress", "redo", "monthly-activity"],
                description: "Stay active tracking media across 6 distinct months.",
            },
            general_veteran: {
                target: 1,
                icon: "flame",
                shape: "shield",
                pattern: "rays",
                name: "MyLists Veteran",
                triggers: [
                    "completed", "planned", "active-status", "dropped", "rating", "comment",
                    "favorite", "redo", "progress", "platform", "game-achievements",
                ],
                description: `Be a member for at least 2 years and log ${VETERAN_MIN_UPDATES_PER_YEAR}+ media updates in each of the last two 12-month periods.`,
                calculate: veteranMembership,
            },
            general_time_1000: {
                name: "A Thousand Hours",
                description: "Track 1,000 total hours of movies, shows, games, books, anime, and manga.",
                icon: "medal",
                shape: "octagon",
                pattern: "rays",
                target: 1000,
                triggers: ["completed", "progress", "redo", "book-details"],
                calculate: totalHours,
            },
            general_time_5000: {
                name: "Five Thousand Hours",
                description: "Track 5,000 total hours across your entire media library.",
                icon: "crown",
                shape: "shield",
                pattern: "rays",
                target: 5000,
                triggers: ["completed", "progress", "redo", "book-details"],
                calculate: totalHours,
            },
            general_full_house: {
                name: "Full House Month",
                description: "Complete titles across 3 or more media types in a single month.",
                icon: "card-random",
                shape: "octagon",
                pattern: "dots",
                target: 3,
                triggers: ["completed", "monthly-activity"],
                calculate: fullHouseMonth,
            },
        },
    });

    // --- Minigames (Moviedle + Which Came First) ------------------------------

    const moviedleWins: AchievementCalculation = (userId) => {
        return getDbClient()
            .select({
                userId: mediadleStats.userId,
                value: sql<number>`COALESCE(SUM(${mediadleStats.totalWon}), 0)`,
            }).from(mediadleStats)
            .where(and(
                eq(mediadleStats.mediaType, MediaType.MOVIES),
                userId !== undefined ? eq(mediadleStats.userId, userId) : undefined,
            )).groupBy(mediadleStats.userId)
            .all();
    };

    const moviedleBestStreak: AchievementCalculation = (userId) => {
        return getDbClient()
            .select({
                userId: mediadleStats.userId,
                value: sql<number>`COALESCE(MAX(${mediadleStats.bestStreak}), 0)`,
            }).from(mediadleStats)
            .where(and(
                eq(mediadleStats.mediaType, MediaType.MOVIES),
                userId !== undefined ? eq(mediadleStats.userId, userId) : undefined,
            )).groupBy(mediadleStats.userId)
            .all();
    };

    const moviedleSniper: AchievementCalculation = (userId) => {
        const query = getDbClient()
            .select({
                userId: userMediadleProgress.userId,
                label: movies.name,
            }).from(userMediadleProgress)
            .innerJoin(dailyMediadle, eq(userMediadleProgress.dailyMediadleId, dailyMediadle.id))
            .innerJoin(movies, eq(dailyMediadle.mediaId, movies.id))
            .where(and(
                eq(dailyMediadle.mediaType, MediaType.MOVIES),
                eq(userMediadleProgress.succeeded, true),
                eq(userMediadleProgress.attempts, 1),
                userId !== undefined ? eq(userMediadleProgress.userId, userId) : undefined,
            )).orderBy(desc(userMediadleProgress.completionTime), asc(userMediadleProgress.id));

        if (userId !== undefined) {
            const match = query.limit(1).get();
            return match ? [{ userId: match.userId, value: 1, label: match.label }] : [];
        }

        return summarizeLabeledRows(query.all());
    };

    const wcfMaxScore: AchievementCalculation = (userId) => {
        return getDbClient()
            .select({
                userId: whichCameFirstRuns.userId,
                value: sql<number>`COALESCE(${max(whichCameFirstRuns.score)}, 0)`,
            }).from(whichCameFirstRuns)
            .where(userId !== undefined ? eq(whichCameFirstRuns.userId, userId) : undefined)
            .groupBy(whichCameFirstRuns.userId)
            .all();
    };

    const wcfMixedMaxScore: AchievementCalculation = (userId) => {
        return getDbClient()
            .select({
                userId: whichCameFirstRuns.userId,
                value: sql<number>`COALESCE(${max(whichCameFirstRuns.score)}, 0)`,
            }).from(whichCameFirstRuns)
            .where(and(
                sql`json_array_length(${whichCameFirstRuns.selectedMediaTypes}) >= 4`,
                userId !== undefined ? eq(whichCameFirstRuns.userId, userId) : undefined,
            )).groupBy(whichCameFirstRuns.userId)
            .all();
    };

    const wcfPhotoFinish: AchievementCalculation = (userId) => {
        return getDbClient()
            .select({
                userId: whichCameFirstRuns.userId,
                value: count(whichCameFirstRounds.id),
            }).from(whichCameFirstRounds)
            .innerJoin(whichCameFirstRuns, eq(whichCameFirstRounds.runId, whichCameFirstRuns.id))
            .where(and(
                eq(whichCameFirstRounds.correct, true),
                sql`ABS(julianday(${whichCameFirstRounds.leftReleaseDate}) - julianday(${whichCameFirstRounds.rightReleaseDate})) < ${WCF_PHOTO_FINISH_MAX_DAYS}`,
                userId !== undefined ? eq(whichCameFirstRuns.userId, userId) : undefined,
            )).groupBy(whichCameFirstRuns.userId)
            .all();
    };

    const wcfCompletedRuns: AchievementCalculation = (userId) => {
        return getDbClient()
            .select({
                userId: whichCameFirstRuns.userId,
                value: count(whichCameFirstRuns.id),
            }).from(whichCameFirstRuns)
            .where(and(
                inArray(whichCameFirstRuns.status, ["won", "lost", "exhausted"]),
                userId !== undefined ? eq(whichCameFirstRuns.userId, userId) : undefined,
            )).groupBy(whichCameFirstRuns.userId)
            .all();
    };

    const minigamesCatalog = defineAchievementCatalog({
        mediaType: null,
        category: AchievementCategory.MINIGAMES,
        entries: {
            minigames_moviedle_first: {
                name: "Pixel Detective",
                description: "Win your first daily Moviedle.",
                icon: "magnifying-glass",
                shape: "circle",
                pattern: "rings",
                target: 1,
                triggers: ["moviedle"],
                calculate: moviedleWins,
            },
            minigames_moviedle_sniper: {
                name: "20/20 Pixel Vision",
                description: "Solve a daily Moviedle on your very first guess.",
                icon: "eye-target",
                shape: "shield",
                pattern: "rays",
                target: 1,
                triggers: ["moviedle"],
                calculate: moviedleSniper,
            },
            minigames_moviedle_streak_7: {
                name: "Weekly Cine-Streak",
                description: "Reach a 7-day winning streak in Moviedle.",
                icon: "flame",
                shape: "octagon",
                pattern: "rays",
                target: 7,
                triggers: ["moviedle"],
                calculate: moviedleBestStreak,
            },
            minigames_moviedle_streak_30: {
                name: "Monthly Cine-Streak",
                description: "Reach a 30-day winning streak in Moviedle.",
                icon: "flame",
                shape: "shield",
                pattern: "rays",
                target: 30,
                triggers: ["moviedle"],
                calculate: moviedleBestStreak,
            },
            minigames_moviedle_wins_30: {
                name: "Moviedle Veteran",
                description: "Win 30 daily Moviedle puzzles.",
                icon: "bullseye",
                shape: "octagon",
                pattern: "rings",
                target: 30,
                triggers: ["moviedle"],
                calculate: moviedleWins,
            },
            minigames_moviedle_wins_100: {
                name: "Moviedle Legend",
                description: "Win 100 daily Moviedle puzzles.",
                icon: "laurel-crown",
                shape: "shield",
                pattern: "rays",
                target: 100,
                triggers: ["moviedle"],
                calculate: moviedleWins,
            },
            minigames_wcf_score_10: {
                name: "Chronology Buff",
                description: "Reach a streak of 10 in a Which Came First run.",
                icon: "alarm-clock",
                shape: "hex",
                pattern: "rings",
                target: 10,
                triggers: ["wcf-score"],
                calculate: wcfMaxScore,
            },
            minigames_wcf_score_20: {
                name: "Timeline Master",
                description: "Reach a streak of 20 in a Which Came First run.",
                icon: "clockwork",
                shape: "shield",
                pattern: "rays",
                target: 20,
                triggers: ["wcf-score"],
                calculate: wcfMaxScore,
            },
            minigames_wcf_photo_finish: {
                name: "Photo Finish",
                description: "Correctly answer a Which Came First round where the two releases were under 180 days apart.",
                icon: "finish-line",
                shape: "octagon",
                pattern: "rays",
                target: 1,
                triggers: ["wcf-photo-finish"],
                calculate: wcfPhotoFinish,
            },
            minigames_wcf_mixed_10: {
                name: "Cross-Media Chaos",
                description: "Reach a streak of 10 in a Which Came First run mixing 4 or more media types.",
                icon: "card-random",
                shape: "hex",
                pattern: "dots",
                target: 10,
                triggers: ["wcf-score"],
                calculate: wcfMixedMaxScore,
            },
            minigames_wcf_runs_10: {
                name: "History Repeats Itself",
                description: "Finish 10 runs of Which Came First.",
                icon: "cycle",
                shape: "circle",
                pattern: "dots",
                target: 10,
                triggers: ["wcf-run-end"],
                calculate: wcfCompletedRuns,
            },
        },
    });

    // --- Community & Curation -------------------------------------------------

    const collectionCount: AchievementCalculation = (userId) => {
        return getDbClient()
            .select({ userId: collections.ownerId, value: count(collections.id) })
            .from(collections)
            .where(userId !== undefined ? eq(collections.ownerId, userId) : undefined)
            .groupBy(collections.ownerId)
            .all();
    };

    const publicCollectionCount: AchievementCalculation = (userId) => {
        return getDbClient()
            .select({ userId: collections.ownerId, value: count(collections.id) })
            .from(collections)
            .where(and(
                eq(collections.privacy, PrivacyType.PUBLIC),
                userId !== undefined ? eq(collections.ownerId, userId) : undefined,
            )).groupBy(collections.ownerId)
            .all();
    };

    const collectionLikesReceived: AchievementCalculation = (userId) => {
        return getDbClient()
            .select({
                userId: collections.ownerId,
                value: count(collectionLikes.id),
            }).from(collectionLikes)
            .innerJoin(collections, eq(collectionLikes.collectionId, collections.id))
            .where(and(
                ne(collections.ownerId, collectionLikes.userId),
                userId !== undefined ? eq(collections.ownerId, userId) : undefined,
            )).groupBy(collections.ownerId)
            .all();
    };

    const annotatedCollectionItems: AchievementCalculation = (userId) => {
        return getDbClient()
            .select({
                userId: collections.ownerId,
                value: count(collectionItems.id),
            }).from(collectionItems)
            .innerJoin(collections, eq(collectionItems.collectionId, collections.id))
            .where(and(
                sql`${collectionItems.annotation} IS NOT NULL AND trim(${collectionItems.annotation}) <> ''`,
                userId !== undefined ? eq(collections.ownerId, userId) : undefined,
            )).groupBy(collections.ownerId)
            .all();
    };

    const crossoverCollection: AchievementCalculation = (userId) => {
        const perCollection = getDbClient()
            .select({
                userId: collections.ownerId,
                collectionId: collectionItems.collectionId,
                typeCount: countDistinct(collectionItems.mediaType).as("type_count"),
            }).from(collectionItems)
            .innerJoin(collections, eq(collectionItems.collectionId, collections.id))
            .where(userId !== undefined ? eq(collections.ownerId, userId) : undefined)
            .groupBy(collections.ownerId, collectionItems.collectionId)
            .as("collection_type_counts");

        return getDbClient()
            .select({
                userId: perCollection.userId,
                value: sql<number>`COALESCE(MAX(${perCollection.typeCount}), 0)`,
            }).from(perCollection)
            .groupBy(perCollection.userId)
            .all();
    };

    const collectionsLikedGiven: AchievementCalculation = (userId) => {
        return getDbClient()
            .select({
                userId: collectionLikes.userId,
                value: count(collectionLikes.id),
            }).from(collectionLikes)
            .innerJoin(collections, eq(collectionLikes.collectionId, collections.id))
            .where(and(
                ne(collections.ownerId, collectionLikes.userId),
                userId !== undefined ? eq(collectionLikes.userId, userId) : undefined,
            )).groupBy(collectionLikes.userId)
            .all();
    };

    const dynamicListCount: AchievementCalculation = (userId) => {
        return getDbClient()
            .select({ userId: dynamicLists.userId, value: count(dynamicLists.id) })
            .from(dynamicLists)
            .where(userId !== undefined ? eq(dynamicLists.userId, userId) : undefined)
            .groupBy(dynamicLists.userId)
            .all();
    };

    const tagCount: AchievementCalculation = (userId) => {
        return getDbClient()
            .select({ userId: mediaTags.userId, value: countDistinct(mediaTags.name) })
            .from(mediaTags)
            .innerJoin(userMediaSettings, and(
                eq(userMediaSettings.userId, mediaTags.userId),
                eq(userMediaSettings.mediaType, mediaTags.mediaType),
                eq(userMediaSettings.active, true),
            )).where(userId !== undefined ? eq(mediaTags.userId, userId) : undefined)
            .groupBy(mediaTags.userId)
            .all();
    };

    const taggedTitlesCount: AchievementCalculation = (userId, scope) => {
        const mediaTypes = userId !== undefined ? getUserActiveMediaTypes(userId, scope) : ALL_MEDIA_TYPES;
        if (mediaTypes.length === 0) return [];

        const userClause = userId !== undefined ? sql`WHERE l.user_id = ${userId}` : sql``;
        const branches = mediaTypes.map((mt) => {
            const tagsTable = sql.raw(`${mt}_tags`);
            const listTable = sql.raw(`${mt}_list`);
            return sql`
                SELECT DISTINCT l.user_id, ${mt} AS media_type, t.list_id
                FROM ${tagsTable} t INNER JOIN ${listTable} l ON l.id = t.list_id ${userClause}
            `;
        });

        const activeJoin = userId !== undefined
            ? sql``
            : sql`INNER JOIN user_media_settings ums ON ums.user_id = tagged.user_id AND ums.media_type = tagged.media_type AND ums.active = 1`;

        return getDbClient().all<{ userId: number; value: number }>(sql`
            SELECT tagged.user_id AS userId, COUNT(*) AS value
            FROM (${sql.join(branches, sql` UNION ALL `)}) AS tagged
            ${activeJoin}
            GROUP BY tagged.user_id
        `);
    };

    const followCount: AchievementCalculation = (userId) => {
        return getDbClient()
            .select({ userId: followers.followerId, value: count(followers.followedId) })
            .from(followers)
            .where(and(
                eq(followers.status, SocialState.ACCEPTED),
                userId !== undefined ? eq(followers.followerId, userId) : undefined,
            )).groupBy(followers.followerId)
            .all();
    };

    const featureEngagement: AchievementCalculation = (userId) => {
        const userFilterVotes = userId !== undefined ? sql`WHERE user_id = ${userId}` : sql``;

        const userFilterReqs = userId !== undefined
            ? sql`WHERE created_by = ${userId}`
            : sql`WHERE created_by IS NOT NULL`;

        return getDbClient().all<{ userId: number; value: number }>(sql`
            SELECT user_id AS userId, COUNT(*) AS value
            FROM (
                SELECT user_id FROM ${featureVotes} ${userFilterVotes}
                UNION ALL
                SELECT created_by AS user_id FROM ${featureRequests} ${userFilterReqs}
            )
            GROUP BY user_id
        `);
    };

    const communityCatalog = defineAchievementCatalog({
        mediaType: null,
        category: AchievementCategory.COMMUNITY,
        entries: {
            community_collection_first: {
                name: "Curator in the Making",
                description: "Create your first custom collection.",
                icon: "bookmark",
                shape: "circle",
                pattern: "rings",
                target: 1,
                triggers: ["collection"],
                calculate: collectionCount,
            },
            community_collection_public: {
                name: "Open Gallery",
                description: "Publish a public collection for the MyLists community to discover.",
                icon: "archive",
                shape: "hex",
                pattern: "rays",
                target: 1,
                triggers: ["collection"],
                calculate: publicCollectionCount,
            },
            community_collection_liked: {
                name: "Crowd Pleaser",
                description: "Receive 5 total likes across your collections.",
                icon: "hearts",
                shape: "octagon",
                pattern: "rays",
                target: 5,
                triggers: ["collection-like-received"],
                calculate: collectionLikesReceived,
            },
            community_collection_annotated: {
                name: "Annotated Archive",
                description: "Write notes or annotations on 10 collection items.",
                icon: "notebook",
                shape: "hex",
                pattern: "dots",
                target: 10,
                triggers: ["collection"],
                calculate: annotatedCollectionItems,
            },
            community_collection_crossover: {
                name: "Crossover Curator",
                description: "Build a collection spanning 3 or more different media types.",
                icon: "compass",
                shape: "octagon",
                pattern: "rings",
                target: 3,
                triggers: ["collection"],
                calculate: crossoverCollection,
            },
            community_collection_supporter: {
                name: "Community Supporter",
                description: "Like 3 collections created by other MyLists members.",
                icon: "hearts",
                shape: "circle",
                pattern: "rings",
                target: 3,
                triggers: ["collection-like-given"],
                calculate: collectionsLikedGiven,
            },
            community_dynamic_list: {
                name: "Spreadsheet Brain",
                description: "Create your first dynamic list with custom filters.",
                icon: "funnel",
                shape: "hex",
                pattern: "dots",
                target: 1,
                triggers: ["dynamic-list"],
                calculate: dynamicListCount,
            },
            community_tags_10: {
                name: "Label Maker",
                description: "Create 10 distinct custom tags to organize your lists.",
                icon: "tag",
                shape: "circle",
                pattern: "dots",
                target: 10,
                triggers: ["tag"],
                calculate: tagCount,
            },
            community_tagged_50: {
                name: "Tag Power User",
                description: "Apply custom tags to 50 titles across your active lists.",
                icon: "tag",
                shape: "octagon",
                pattern: "rays",
                target: 50,
                triggers: ["tag"],
                calculate: taggedTitlesCount,
            },
            community_follow_first: {
                name: "Social Butterfly",
                description: "Follow another MyLists member to keep up with their tracking feed.",
                icon: "team",
                shape: "circle",
                pattern: "rings",
                target: 1,
                triggers: ["follow"],
                calculate: followCount,
            },
            community_feature_vote: {
                name: "Backseat Product Manager",
                description: "Vote on or submit a feature request for MyLists.",
                icon: "vote",
                shape: "hex",
                pattern: "rings",
                target: 1,
                triggers: ["feature-vote"],
                calculate: featureEngagement,
            },
        },
    });

    // --- Secrets & Easter Eggs ------------------------------------------------

    const wcfRoundOneLoss: AchievementCalculation = (userId) => {
        return getDbClient()
            .select({ userId: whichCameFirstRuns.userId, value: count(whichCameFirstRuns.id) })
            .from(whichCameFirstRuns)
            .where(and(
                eq(whichCameFirstRuns.status, "lost"),
                eq(whichCameFirstRuns.score, 0),
                userId !== undefined ? eq(whichCameFirstRuns.userId, userId) : undefined,
            )).groupBy(whichCameFirstRuns.userId)
            .all();
    };

    const moviedleBuzzerBeater: AchievementCalculation = (userId) => {
        const query = getDbClient()
            .select({
                userId: userMediadleProgress.userId,
                label: movies.name,
            }).from(userMediadleProgress)
            .innerJoin(dailyMediadle, eq(userMediadleProgress.dailyMediadleId, dailyMediadle.id))
            .innerJoin(movies, eq(dailyMediadle.mediaId, movies.id))
            .where(and(
                eq(dailyMediadle.mediaType, MediaType.MOVIES),
                eq(userMediadleProgress.succeeded, true),
                eq(userMediadleProgress.attempts, dailyMediadle.pixelationLevels),
                userId !== undefined ? eq(userMediadleProgress.userId, userId) : undefined,
            )).orderBy(desc(userMediadleProgress.completionTime), asc(userMediadleProgress.id));

        if (userId !== undefined) {
            const match = query.limit(1).get();
            return match ? [{ userId: match.userId, value: 1, label: match.label }] : [];
        }

        return summarizeLabeledRows(query.all());
    };

    const harshCritic: AchievementCalculation = (userId, scope) => {
        const source = buildActiveMediaSource(userId, scope, ({ listTable }) => sql`
            AND ${listTable.rating} IS NOT NULL
            AND ${listTable.rating} <= 2
            AND ${listTable.comment} IS NOT NULL
            AND trim(${listTable.comment}) <> ''
        `);

        if (!source) return finishSingleTargetSecret([], userId, scope);
        const limitClause = userId !== undefined ? sql`LIMIT 1` : sql``;

        const rows = getDbClient()
            .all<{ userId: number; label: string | null }>(sql`
                SELECT all_media.user_id AS userId, all_media.title AS label
                FROM (${source}) AS all_media
                ORDER BY COALESCE(all_media.last_updated, all_media.added_at) DESC, all_media.title ASC
                ${limitClause}
            `);

        return finishSingleTargetSecret(rows, userId, scope);
    };

    const backlogSlayer: AchievementCalculation = (userId, scope) => {
        const source = buildActiveMediaSource(userId, scope, ({ listTable }) => sql`
            AND ${listTable.status} = ${Status.COMPLETED}
            AND ${listTable.addedAt} IS NOT NULL
        `);

        if (!source) return finishSingleTargetSecret([], userId, scope);
        const limitClause = userId !== undefined ? sql`LIMIT 1` : sql``;

        const rows = getDbClient()
            .all<{ userId: number; label: string | null }>(sql`
                SELECT all_media.user_id AS userId, all_media.title AS label
                FROM (${source}) AS all_media
                INNER JOIN user_media_update u
                    ON u.user_id = all_media.user_id
                   AND u.media_type = all_media.media_type
                   AND u.media_id = all_media.media_id
                WHERE u.update_type = ${UpdateType.STATUS}
                  AND json_extract(u.payload, '$.new_value') = ${Status.COMPLETED}
                  AND json_extract(u.payload, '$.old_value') IS NOT NULL
                  AND json_extract(u.payload, '$.old_value') <> ${Status.COMPLETED}
                  AND (julianday(u.timestamp) - julianday(all_media.added_at)) >= 365
                ORDER BY u.timestamp DESC, all_media.title ASC
                ${limitClause}
            `);

        return finishSingleTargetSecret(rows, userId, scope);
    };

    const superfan: AchievementCalculation = (userId, scope) => {
        const limitClause = userId !== undefined ? sql`LIMIT 1` : sql``;
        const targetTypes = resolveTargetMediaTypes(REDO_MEDIA_TYPES, userId, scope);

        if (targetTypes.length === 0) {
            return finishSingleTargetSecret([], userId, scope);
        }

        const branches = targetTypes.map((mt) => {
            if (mt === MediaType.SERIES || mt === MediaType.ANIME) {
                const { mediaTable, listTable, seasonStateTable } = (mt === MediaType.SERIES
                    ? seriesServerDefinition : animeServerDefinition).repository.tables;

                const userClause = buildUserExclusionClause(listTable.userId, userId, scope?.excludeUserIds);
                const mediaClause = scope?.mediaId !== undefined ? sql`AND ${listTable.mediaId} = ${scope.mediaId}` : sql``;

                return sql`
                    SELECT ${listTable.userId} AS user_id, ${mt} AS media_type, ${mediaTable.name} AS title,
                           MAX(${seasonStateTable.redo}) AS max_redo, ${listTable.addedAt} AS added_at, 
                           ${listTable.lastUpdated} AS last_updated
                    FROM ${seasonStateTable}
                    INNER JOIN ${listTable} ON ${listTable.id} = ${seasonStateTable.listId}
                    INNER JOIN ${mediaTable} ON ${mediaTable.id} = ${listTable.mediaId}
                    WHERE ${seasonStateTable.redo} >= 3 ${userClause} ${mediaClause}
                    GROUP BY ${listTable.id}
                `;
            }

            const { mediaTable, listTable } = getServerMediaDefinition(mt).repository.tables;

            const titleExpr = getMediaTitleExpr(mediaTable, listTable);
            const userClause = buildUserExclusionClause(listTable.userId, userId, scope?.excludeUserIds);
            const mediaClause = scope?.mediaId !== undefined ? sql`AND ${listTable.mediaId} = ${scope.mediaId}` : sql``;

            return sql`
                SELECT ${listTable.userId} AS user_id, ${mt} AS media_type, ${titleExpr} AS title,
                       ${listTable.redo} AS max_redo, ${listTable.addedAt} AS added_at, ${listTable.lastUpdated} AS last_updated
                FROM ${listTable}
                INNER JOIN ${mediaTable} ON ${mediaTable.id} = ${listTable.mediaId}
                WHERE ${listTable.redo} >= 3 ${userClause} ${mediaClause}
            `;
        });

        const activeJoin = userId !== undefined
            ? sql``
            : sql`INNER JOIN user_media_settings ums ON ums.user_id = repeats.user_id AND ums.media_type = repeats.media_type AND ums.active = 1`;

        const rows = getDbClient()
            .all<{ userId: number; label: string | null }>(sql`
                SELECT repeats.user_id AS userId, repeats.title AS label
                FROM (${sql.join(branches, sql` UNION ALL `)}) AS repeats
                ${activeJoin}
                ORDER BY repeats.max_redo DESC, COALESCE(repeats.last_updated, repeats.added_at) DESC, repeats.title ASC
                ${limitClause}
            `);

        return finishSingleTargetSecret(rows, userId, scope);
    };

    const loveLetter: AchievementCalculation = (userId, scope) => {
        const source = buildActiveMediaSource(userId, scope, ({ listTable }) => sql`
            AND ${listTable.rating} = 10
            AND ${listTable.favorite} = 1
            AND ${listTable.comment} IS NOT NULL
            AND trim(${listTable.comment}) <> ''
        `);

        if (!source) return finishSingleTargetSecret([], userId, scope);
        const limitClause = userId !== undefined ? sql`LIMIT 1` : sql``;

        const rows = getDbClient()
            .all<{ userId: number; label: string | null }>(sql`
                SELECT all_media.user_id AS userId, all_media.title AS label
                FROM (${source}) AS all_media
                ORDER BY COALESCE(all_media.last_updated, all_media.added_at) DESC, all_media.title ASC
                ${limitClause}
            `);

        return finishSingleTargetSecret(rows, userId, scope);
    };

    const dayOne: AchievementCalculation = (userId, scope) => {
        const source = buildActiveMediaSource(userId, scope, ({ listTable }) => sql`
            AND ${listTable.status} = ${Status.COMPLETED}
        `);

        if (!source) return finishSingleTargetSecret([], userId, scope);
        const limitClause = userId !== undefined ? sql`LIMIT 1` : sql``;

        const rows = getDbClient()
            .all<{ userId: number; label: string | null }>(sql`
                SELECT all_media.user_id AS userId, all_media.title AS label
                FROM (${source}) AS all_media
                INNER JOIN user_media_update u
                    ON u.user_id = all_media.user_id
                   AND u.media_type = all_media.media_type
                   AND u.media_id = all_media.media_id
                WHERE u.update_type = ${UpdateType.STATUS}
                  AND json_extract(u.payload, '$.new_value') = ${Status.COMPLETED}
                  AND all_media.release_date IS NOT NULL
                  AND substr(all_media.release_date, 1, 10) GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'
                  AND (julianday(substr(u.timestamp, 1, 10)) - julianday(substr(all_media.release_date, 1, 10))) BETWEEN -1 AND 3
                  AND (all_media.added_at IS NULL OR julianday(substr(u.timestamp, 1, 10)) >= julianday(substr(all_media.added_at, 1, 10)) - 1)
                ORDER BY u.timestamp DESC, all_media.title ASC
                ${limitClause}
            `);

        return finishSingleTargetSecret(rows, userId, scope);
    };

    const sunkCost: AchievementCalculation = (userId, scope) => {
        const limitClause = userId !== undefined ? sql`LIMIT 1` : sql``;
        const targetTypes = resolveTargetMediaTypes([MediaType.SERIES, MediaType.ANIME, MediaType.BOOKS, MediaType.MANGA], userId, scope);

        if (targetTypes.length === 0) {
            return finishSingleTargetSecret([], userId, scope);
        }

        const branches = targetTypes.map((mt) => {
            if (mt === MediaType.SERIES || mt === MediaType.ANIME) {
                const { mediaTable, listTable, seasonStateTable, epsPerSeasonTable } = (
                    mt === MediaType.SERIES ? seriesServerDefinition : animeServerDefinition
                ).repository.tables;

                const userClause = userId !== undefined ? sql`AND ${listTable.userId} = ${userId}` : sql``;
                const mediaClause = scope?.mediaId !== undefined ? sql`AND ${listTable.mediaId} = ${scope.mediaId}` : sql``;

                return sql`
                    SELECT ${listTable.userId} AS user_id, ${mt} AS media_type, ${mediaTable.name} AS title,
                           ${listTable.addedAt} AS added_at, ${listTable.lastUpdated} AS last_updated
                    FROM ${listTable}
                    INNER JOIN ${mediaTable} ON ${mediaTable.id} = ${listTable.mediaId}
                    WHERE ${listTable.status} = ${Status.DROPPED}
                      AND ${mediaTable.totalEpisodes} >= 4
                      ${userClause} ${mediaClause}
                      AND (
                          CASE WHEN ${listTable.redo} = 0 THEN ${listTable.total}
                          ELSE ${listTable.total} - COALESCE((
                              SELECT SUM(${seasonStateTable.redo} * ${epsPerSeasonTable.episodes})
                              FROM ${seasonStateTable}
                              INNER JOIN ${epsPerSeasonTable}
                                  ON ${epsPerSeasonTable.mediaId} = ${listTable.mediaId}
                                 AND ${epsPerSeasonTable.season} = ${seasonStateTable.season}
                              WHERE ${seasonStateTable.listId} = ${listTable.id} AND ${seasonStateTable.redo} > 0
                          ), 0)
                          END
                      ) BETWEEN ${mediaTable.totalEpisodes} * 0.75 AND ${mediaTable.totalEpisodes} - 1
                `;
            }

            if (mt === MediaType.BOOKS) {
                const { mediaTable, listTable } = booksServerDefinition.repository.tables;
                const userClause = userId !== undefined ? sql`AND ${listTable.userId} = ${userId}` : sql``;
                const mediaClause = scope?.mediaId !== undefined ? sql`AND ${listTable.mediaId} = ${scope.mediaId}` : sql``;

                return sql`
                    SELECT ${listTable.userId} AS user_id, ${mt} AS media_type, ${getMediaTitleExpr(mediaTable, listTable)} AS title,
                           ${listTable.addedAt} AS added_at, ${listTable.lastUpdated} AS last_updated
                    FROM ${listTable}
                    INNER JOIN ${mediaTable} ON ${mediaTable.id} = ${listTable.mediaId}
                    WHERE ${listTable.status} = ${Status.DROPPED}
                      AND ${listTable.customPages} >= 50
                      AND ${listTable.actualPage} IS NOT NULL
                      AND ${listTable.actualPage} >= ${listTable.customPages} * 0.75
                      AND ${listTable.actualPage} < ${listTable.customPages}
                      ${userClause} ${mediaClause}
                `;
            }

            if (mt === MediaType.MANGA) {
                const { mediaTable, listTable } = mangaServerDefinition.repository.tables;
                const userClause = userId !== undefined ? sql`AND ${listTable.userId} = ${userId}` : sql``;
                const mediaClause = scope?.mediaId !== undefined ? sql`AND ${listTable.mediaId} = ${scope.mediaId}` : sql``;

                return sql`
                    SELECT ${listTable.userId} AS user_id, ${mt} AS media_type, ${mediaTable.name} AS title,
                           ${listTable.addedAt} AS added_at, ${listTable.lastUpdated} AS last_updated
                    FROM ${listTable}
                    INNER JOIN ${mediaTable} ON ${mediaTable.id} = ${listTable.mediaId}
                    WHERE ${listTable.status} = ${Status.DROPPED}
                      AND ${mediaTable.chapters} IS NOT NULL
                      AND ${mediaTable.chapters} >= 10
                      AND ${listTable.currentChapter} >= ${mediaTable.chapters} * 0.75
                      AND ${listTable.currentChapter} < ${mediaTable.chapters}
                      ${userClause} ${mediaClause}
                `;
            }

            return sql`SELECT 0 AS user_id, '' AS media_type, '' AS title, '' AS added_at, '' AS last_updated WHERE 0`;
        });

        const activeJoin = userId !== undefined
            ? sql``
            : sql`INNER JOIN user_media_settings ums ON ums.user_id = dropped.user_id AND ums.media_type = dropped.media_type AND ums.active = 1`;

        const rows = getDbClient()
            .all<{ userId: number; label: string | null }>(sql`
                SELECT dropped.user_id AS userId, dropped.title AS label
                FROM (${sql.join(branches, sql` UNION ALL `)}) AS dropped
                ${activeJoin}
                ORDER BY COALESCE(dropped.last_updated, dropped.added_at) DESC, dropped.title ASC
                ${limitClause}
            `);

        return finishSingleTargetSecret(rows, userId, scope);
    };

    const changeOfHeart: AchievementCalculation = (userId, scope) => {
        const source = buildActiveMediaSource(userId, scope, ({ listTable }) => sql`
            AND ${listTable.status} = ${Status.COMPLETED}
        `);

        if (!source) return finishSingleTargetSecret([], userId, scope);
        const limitClause = userId !== undefined ? sql`LIMIT 1` : sql``;

        const rows = getDbClient()
            .all<{ userId: number; label: string | null }>(sql`
                SELECT all_media.user_id AS userId, all_media.title AS label
                FROM (${source}) AS all_media
                INNER JOIN user_media_update u
                    ON u.user_id = all_media.user_id
                   AND u.media_type = all_media.media_type
                   AND u.media_id = all_media.media_id
                WHERE u.update_type = ${UpdateType.STATUS}
                  AND (
                      json_extract(u.payload, '$.old_value') = ${Status.DROPPED}
                      OR json_extract(u.payload, '$.new_value') = ${Status.DROPPED}
                  )
                ORDER BY u.timestamp DESC, all_media.title ASC
                ${limitClause}
            `);

        return finishSingleTargetSecret(rows, userId, scope);
    };

    const getGamesHltbCandidates = (userId?: number, scope?: AchievementEvaluationScope) => {
        return memoizeEvaluation(scope, GAMES_HLTB_SECRETS_MEMO_KEY, () => {
            return getDbClient()
                .select({
                    label: games.name,
                    userId: gamesList.userId,
                    playtime: gamesList.playtime,
                    hltbMainTime: games.hltbMainTime,
                    lastUpdated: gamesList.lastUpdated,
                }).from(gamesList)
                .innerJoin(games, eq(gamesList.mediaId, games.id))
                .innerJoin(userMediaSettings, and(
                    eq(userMediaSettings.userId, gamesList.userId),
                    eq(userMediaSettings.mediaType, MediaType.GAMES),
                    eq(userMediaSettings.active, true),
                )).where(and(
                    eq(gamesList.status, Status.COMPLETED),
                    gte(games.hltbMainTime, 5),
                    or(
                        and(gt(gamesList.playtime, 0), sql`(CAST(${gamesList.playtime} AS REAL) / 60.0) < (${games.hltbMainTime} * 0.6)`),
                        sql`(CAST(${gamesList.playtime} AS REAL) / 60.0) >= (${games.hltbMainTime} * 2.5)`,
                    ),
                    userId !== undefined ? eq(gamesList.userId, userId) : undefined,
                    scope?.mediaId !== undefined ? eq(gamesList.mediaId, scope.mediaId) : undefined,
                )).all();
        });
    };

    const speedrunner: AchievementCalculation = (userId, scope) => {
        const rows = getGamesHltbCandidates(userId, scope)
            .filter((row) => (row.playtime ?? 0) > 0 && row.hltbMainTime !== null && ((row.playtime ?? 0) / 60) < row.hltbMainTime * 0.6)
            .sort((a, b) => (b.lastUpdated ?? "").localeCompare(a.lastUpdated ?? "") || a.label.localeCompare(b.label));

        return finishSingleTargetSecret(rows, userId, scope);
    };

    const scenicRoute: AchievementCalculation = (userId, scope) => {
        const rows = getGamesHltbCandidates(userId, scope)
            .filter((row) => row.hltbMainTime !== null && ((row.playtime ?? 0) / 60) >= row.hltbMainTime * 2.5)
            .sort((a, b) => (b.playtime ?? 0) - (a.playtime ?? 0) || a.label.localeCompare(b.label));

        return finishSingleTargetSecret(rows, userId, scope);
    };

    const spookySeason: AchievementCalculation = (userId, scope) => {
        if (userId !== undefined && scope?.mediaId !== undefined) {
            const month = scope.loggedAt
                ? scope.loggedAt.slice(5, 7)
                : String(new Date().getUTCMonth() + 1).padStart(2, "0");

            if (month !== "10") {
                return [{ userId, value: 0, monotonic: true }];
            }
        }

        const limitClause = userId !== undefined ? sql`LIMIT 1` : sql``;
        const mediaTypes = resolveTargetMediaTypes(ALL_MEDIA_TYPES, userId, scope);
        if (mediaTypes.length === 0) return finishSingleTargetSecret([], userId, scope);

        const branches = mediaTypes.map((mt) => {
            const { mediaTable, listTable, genreTable } = getServerMediaDefinition(mt).repository.tables;

            const titleExpr = getMediaTitleExpr(mediaTable, listTable);
            const userClause = userId !== undefined ? sql`AND ${listTable.userId} = ${userId}` : sql``;
            const mediaClause = scope?.mediaId !== undefined ? sql`AND ${listTable.mediaId} = ${scope.mediaId}` : sql``;

            const activeJoin = userId !== undefined
                ? sql``
                : sql`INNER JOIN ${userMediaSettings} ON ${userMediaSettings.userId} = ${listTable.userId} 
                AND ${userMediaSettings.mediaType} = ${mt} AND ${userMediaSettings.active} = 1`;

            return sql`
                SELECT ${listTable.userId} AS user_id, ${titleExpr} AS title, ${userMediaUpdate.timestamp} AS timestamp
                FROM ${listTable}
                INNER JOIN ${mediaTable} ON ${mediaTable.id} = ${listTable.mediaId}
                ${activeJoin}
                INNER JOIN ${userMediaUpdate}
                    ON ${userMediaUpdate.userId} = ${listTable.userId}
                   AND ${userMediaUpdate.mediaType} = ${mt}
                   AND ${userMediaUpdate.mediaId} = ${listTable.mediaId}
                WHERE ${listTable.status} = ${Status.COMPLETED}
                  AND ${userMediaUpdate.updateType} = ${UpdateType.STATUS}
                  AND json_extract(${userMediaUpdate.payload}, '$.new_value') = ${Status.COMPLETED}
                  AND substr(${userMediaUpdate.timestamp}, 6, 2) = '10'
                  AND EXISTS (
                      SELECT 1 FROM ${genreTable}
                      WHERE ${genreTable.mediaId} = ${listTable.mediaId}
                        AND lower(${genreTable.name}) LIKE '%horror%'
                  )
                  ${userClause} ${mediaClause}
            `;
        });

        const rows = getDbClient()
            .all<{ userId: number; label: string | null }>(sql`
                SELECT matches.user_id AS userId, matches.title AS label
                FROM (${sql.join(branches, sql` UNION ALL `)}) AS matches
                ORDER BY matches.timestamp DESC, matches.title ASC
                ${limitClause}
            `);

        return finishSingleTargetSecret(rows, userId, scope);
    };

    const tripleFeature: AchievementCalculation = (userId, scope) => {
        const userClause = userId !== undefined ? sql`AND u.user_id = ${userId}` : sql``;

        const recentClause = userId !== undefined && scope?.mediaId !== undefined
            ? scope.loggedAt
                ? sql`AND u.timestamp >= ${`${scope.loggedAt} 00:00:00`} AND u.timestamp <= ${`${scope.loggedAt} 23:59:59`}`
                : sql`AND u.timestamp >= datetime('now', '-2 days')`
            : sql``;

        const rows = getDbClient()
            .all<{ userId: number; value: number }>(sql`
                SELECT day_counts.user_id AS userId, 1 AS value
                FROM (
                    SELECT u.user_id, substr(u.timestamp, 1, 10) AS day
                    FROM user_media_update u
                    INNER JOIN user_media_settings ums
                        ON ums.user_id = u.user_id
                       AND ums.media_type = 'movies'
                       AND ums.active = 1
                    WHERE u.media_type = 'movies'
                      AND u.update_type = ${UpdateType.STATUS}
                      AND json_extract(u.payload, '$.new_value') = ${Status.COMPLETED}
                      ${userClause}
                      ${recentClause}
                    GROUP BY u.user_id, substr(u.timestamp, 1, 10)
                    HAVING COUNT(DISTINCT u.media_id) >= 3
                ) AS day_counts
                GROUP BY day_counts.user_id
            `);

        if (rows.length === 0 && userId !== undefined && scope?.mediaId !== undefined) {
            return [{ userId, value: 0, monotonic: true }];
        }

        return rows;
    };

    const backlogHoarder: AchievementCalculation = (userId, scope) => {
        return getUserMediaSettingsSummary(userId, scope).map(row => ({ userId: row.userId, value: row.planned >= 100 ? 1 : 0 }));
    }

    const lifesTooShort: AchievementCalculation = (userId, scope) => {
        return getUserMediaSettingsSummary(userId, scope).map(row => ({ userId: row.userId, value: row.dropped >= 15 ? 1 : 0 }));

    }

    const customTouch: AchievementCalculation = (userId, scope) => {
        const source = buildActiveMediaSource(userId, scope, ({ listTable }) => sql`
            AND ${listTable.customCover} IS NOT NULL
            AND trim(${listTable.customCover}) <> ''
        `);

        if (!source) return finishSingleTargetSecret([], userId, scope);
        const limitClause = userId !== undefined ? sql`LIMIT 1` : sql``;

        const rows = getDbClient()
            .all<{ userId: number; label: string | null }>(sql`
                SELECT all_media.user_id AS userId, all_media.title AS label
                FROM (${source}) AS all_media
                ORDER BY COALESCE(all_media.last_updated, all_media.added_at) DESC, all_media.title ASC
                ${limitClause}
            `);

        return finishSingleTargetSecret(rows, userId, scope);
    };

    const secretsCatalog = defineAchievementCatalog({
        mediaType: null,
        category: AchievementCategory.SECRETS,
        entries: {
            secret_privacy_policy: {
                name: "Wait, Someone Actually Read It?",
                description: "Actually visit the Privacy Policy page. Respect.",
                icon: "secret-book",
                shape: "diamond",
                pattern: "rings",
                secret: true,
                target: 1,
            },
            secret_command_palette: {
                name: "Mouse? Never Heard of Her",
                description: "Open the Command Palette with a keyboard shortcut.",
                icon: "keyboard",
                shape: "diamond",
                pattern: "rays",
                secret: true,
                target: 1,
            },
            secret_night_owl: {
                name: "Just One More...",
                description: "Log a media update between 2:00 AM and 5:00 AM your local time.",
                icon: "owl",
                shape: "diamond",
                pattern: "rings",
                secret: true,
                target: 1,
            },
            secret_not_found: {
                name: "Lost in the Archives",
                description: "Wander onto a 404 page that doesn't exist.",
                icon: "maze",
                shape: "diamond",
                pattern: "rings",
                secret: true,
                target: 1,
            },
            secret_konami_code: {
                name: "Up, Up, Down, Down...",
                description: "Enter the Konami Code anywhere on MyLists.",
                icon: "retro-controller",
                shape: "diamond",
                pattern: "rays",
                secret: true,
                target: 1,
            },
            secret_wcf_round1_loss: {
                name: "Time Is a Flat Circle",
                description: "Lose a Which Came First run on the very first round.",
                icon: "jester",
                shape: "diamond",
                pattern: "dots",
                secret: true,
                target: 1,
                triggers: ["wcf-run-end"],
                calculate: wcfRoundOneLoss,
            },
            secret_moviedle_buzzer: {
                name: "Buzzer Beater",
                description: "Solve a daily Moviedle on your very last guess.",
                icon: "checkered-flag",
                shape: "diamond",
                pattern: "rays",
                secret: true,
                target: 1,
                triggers: ["moviedle"],
                calculate: moviedleBuzzerBeater,
            },
            secret_harsh_critic: {
                name: "Professional Hater",
                description: "Give a title a low rating (2 or below, or Angry/Poop) and write a comment explaining why.",
                icon: "thumb-down",
                shape: "diamond",
                pattern: "rays",
                secret: true,
                target: 1,
                triggers: ["rating", "comment"],
                calculate: harshCritic,
            },
            secret_love_letter: {
                name: "Certified Masterpiece",
                description: "Give a title a top rating (10 or Love), favorite it, and write a comment about it.",
                icon: "love-letter",
                shape: "diamond",
                pattern: "rays",
                secret: true,
                target: 1,
                triggers: ["rating", "favorite", "comment"],
                calculate: loveLetter,
            },
            secret_backlog_slayer: {
                name: "The Backlog Remembers",
                description: "Complete a title that sat in your list for over a year.",
                icon: "cobweb",
                shape: "diamond",
                pattern: "rays",
                secret: true,
                target: 1,
                triggers: ["completed"],
                calculate: backlogSlayer,
            },
            secret_superfan: {
                target: 1,
                secret: true,
                icon: "infinity",
                pattern: "rings",
                shape: "diamond",
                triggers: ["redo"],
                calculate: superfan,
                name: "Memorized Every Line",
                mediaTypes: REDO_MEDIA_TYPES,
                description: "Rewatch or reread the same title 3 or more times.",
            },
            secret_day_one: {
                name: "Day One Fan",
                description: "Complete a title within 3 days of its release date.",
                icon: "rocket",
                shape: "diamond",
                pattern: "rays",
                secret: true,
                target: 1,
                triggers: ["completed", "book-details"],
                calculate: dayOne,
            },
            secret_sunk_cost: {
                name: "So Close, Yet So Dropped",
                description: "Drop a series, anime, book, or manga after reaching at least 75% progress.",
                icon: "broken-heart",
                shape: "diamond",
                pattern: "dots",
                secret: true,
                target: 1,
                mediaTypes: [MediaType.SERIES, MediaType.ANIME, MediaType.BOOKS, MediaType.MANGA],
                triggers: ["dropped", "progress", "book-details"],
                calculate: sunkCost,
            },
            secret_change_of_heart: {
                name: "Change of Heart",
                description: "Complete a title you had previously dropped. Second chances pay off.",
                icon: "heart-plus",
                shape: "diamond",
                pattern: "rays",
                secret: true,
                target: 1,
                triggers: ["completed"],
                calculate: changeOfHeart,
            },
            secret_speedrunner: {
                name: "Speedrunner",
                description: "Complete a game (5h+ on HowLongToBeat) in under 60% of its main story time.",
                icon: "sprint",
                shape: "diamond",
                pattern: "rays",
                secret: true,
                target: 1,
                mediaTypes: [MediaType.GAMES],
                triggers: ["completed", "progress"],
                calculate: speedrunner,
            },
            secret_scenic_route: {
                name: "Took the Scenic Route",
                description: "Spend at least 2.5x the HowLongToBeat main story time on a completed game (5h+ HLTB).",
                icon: "snail",
                shape: "diamond",
                pattern: "rings",
                secret: true,
                target: 1,
                mediaTypes: [MediaType.GAMES],
                triggers: ["completed", "progress"],
                calculate: scenicRoute,
            },
            secret_spooky_season: {
                name: "Spooky Season",
                description: "Complete a Horror title during October.",
                icon: "pumpkin",
                shape: "diamond",
                pattern: "dots",
                secret: true,
                target: 1,
                triggers: ["completed"],
                calculate: spookySeason,
            },
            secret_triple_feature: {
                name: "Triple Feature",
                description: "Complete 3 movies on the same day. Cinema marathon mode.",
                icon: "popcorn",
                shape: "diamond",
                pattern: "rays",
                secret: true,
                target: 1,
                mediaTypes: [MediaType.MOVIES],
                triggers: ["completed"],
                calculate: tripleFeature,
            },
            secret_backlog_hoarder: {
                name: "Backlog Hoarder",
                description: "Have 100 or more titles sitting in Planned at once. You'll get to them eventually.",
                icon: "backpack",
                shape: "diamond",
                pattern: "dots",
                secret: true,
                target: 1,
                triggers: ["planned"],
                calculate: backlogHoarder,
            },
            secret_lifes_too_short: {
                name: "Life's Too Short",
                description: "Drop 15 titles across your active lists. No shame in moving on.",
                icon: "broken-heart",
                shape: "diamond",
                pattern: "dots",
                secret: true,
                target: 1,
                triggers: ["dropped"],
                calculate: lifesTooShort,
            },
            secret_custom_touch: {
                name: "Custom Touch",
                description: "Set a custom cover image on any title in your library.",
                icon: "paint-brush",
                shape: "diamond",
                pattern: "rings",
                secret: true,
                target: 1,
                triggers: ["custom-cover"],
                calculate: customTouch,
            },
        },
    });

    return [generalCatalog, minigamesCatalog, communityCatalog, secretsCatalog];
};
