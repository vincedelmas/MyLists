import {SearchType} from "@/lib/schemas";
import {alias} from "drizzle-orm/sqlite-core";
import {DeltaStats} from "@/lib/types/stats.types";
import {MediaType, Status} from "@/lib/utils/enums";
import {UserMediaStats} from "@/lib/types/user-media.types";
import {getDbClient} from "@/lib/server/database/async-storage";
import {getPublishedMediaSettings} from "@/lib/utils/media/list-activation";
import {resolvePagination, resolveSorting} from "@/lib/server/database/pagination";
import {RARE_RARITY_THRESHOLD, ULTRA_RARE_RARITY_THRESHOLD} from "@/lib/utils/achievements";
import {and, count, countDistinct, eq, exists, gt, inArray, isNotNull, isNull, or, SQL, sql, sum} from "drizzle-orm";
import {achievement, user, userAchievement, userMediaSettings, userMediaStatsHistory} from "@/lib/server/database/schema";


export class StatsRepository {
    static async userActiveMediaSettings(userId: number) {
        return getDbClient()
            .select()
            .from(userMediaSettings)
            .where(and(eq(userMediaSettings.userId, userId), eq(userMediaSettings.active, true)));
    }

    static updateUserMediaListSettings(userId: number, payload: Partial<Record<MediaType, boolean>>, notifications: Record<MediaType, boolean>) {
        const previousActive = new Set(
            getDbClient()
                .select({ mediaType: userMediaSettings.mediaType })
                .from(userMediaSettings)
                .where(and(eq(userMediaSettings.userId, userId), eq(userMediaSettings.active, true)))
                .all()
                .map((row) => row.mediaType),
        );

        const updateCases = Object.entries(payload).map(([mediaType, active]) => {
            return sql`WHEN ${userMediaSettings.mediaType} = ${mediaType} THEN ${active}`;
        });

        const notificationCases = Object.entries(notifications).map(([mediaType, enabled]) => {
            return sql`WHEN ${userMediaSettings.mediaType} = ${mediaType} THEN ${enabled}`;
        });

        getDbClient()
            .update(userMediaSettings)
            .set({
                active: sql`
                    CASE ${sql.join(updateCases, sql` `)} 
                    ELSE ${userMediaSettings.active} 
                    END`,
                releaseNotificationsEnabled: sql`
                    CASE ${sql.join(notificationCases, sql` `)} 
                    ELSE ${userMediaSettings.releaseNotificationsEnabled} 
                    END`,
            })
            .where(eq(userMediaSettings.userId, userId))
            .run();

        const enabledMediaTypes: MediaType[] = [];
        const disabledMediaTypes: MediaType[] = [];

        for (const [mediaType, enabled] of Object.entries(payload) as Array<[MediaType, boolean | undefined]>) {
            if (enabled === true && !previousActive.has(mediaType)) enabledMediaTypes.push(mediaType);
            else if (enabled === false && previousActive.has(mediaType)) disabledMediaTypes.push(mediaType);
        }

        return { enabledMediaTypes, disabledMediaTypes };
    }

    static updateUserPreComputedStatsWithDelta(userId: number, mediaType: MediaType, mediaId: number, delta: DeltaStats) {
        type UserMediaSettingsUpdate = Partial<{
            [K in keyof typeof userMediaSettings]: (typeof userMediaSettings)[K] | ReturnType<typeof sql>;
        }>;

        const setUpdates: UserMediaSettingsUpdate = {};

        const numericFields: (keyof DeltaStats)[] = [
            "timeSpent", "views", "totalEntries", "totalRedo", "entriesRated",
            "sumEntriesRated", "entriesCommented", "entriesFavorites", "totalSpecific",
        ];

        for (const field of numericFields) {
            const deltaValue = delta[field];
            if (deltaValue !== undefined && deltaValue !== 0) {
                setUpdates[field] = field === "sumEntriesRated"
                    ? sql`ROUND(${userMediaSettings.sumEntriesRated} + ${deltaValue}, 10)`
                    : sql`${userMediaSettings[field]} + ${deltaValue}`;
            }
        }

        if (delta.timeSpent !== undefined && delta.timeSpent < 0) {
            // Maintenance recalculates cached time for all media types
            setUpdates.timeSpent = sql`MAX(0, ${userMediaSettings.timeSpent} + ${delta.timeSpent})`;
        }

        const statusChanges = Object.entries(delta.statusCounts ?? {}).filter(([, change]) => change !== 0);
        if (statusChanges.length > 0) {
            let jsonUpdateSql = sql`${userMediaSettings.statusCounts}`;
            for (const [status, change] of statusChanges) {
                jsonUpdateSql = sql`json_set(
                    COALESCE(${jsonUpdateSql}, '{}'),
                    '$.${sql.raw(status)}',
                    COALESCE(json_extract(COALESCE(${jsonUpdateSql}, '{}'), '$.${sql.raw(status)}'), 0) + ${change}
                )`;
            }
            setUpdates.statusCounts = jsonUpdateSql;
        }

        if (Object.keys(setUpdates).length === 0) {
            return;
        }

        const [lastUpdate] = getDbClient()
            .update(userMediaSettings)
            .set(setUpdates)
            .where(and(eq(userMediaSettings.userId, userId), eq(userMediaSettings.mediaType, mediaType)))
            .returning().all();

        if (lastUpdate) {
            const { id: _id, ...updateSnapshot } = lastUpdate;
            getDbClient()
                .insert(userMediaStatsHistory)
                .values({
                    mediaId: mediaId,
                    ...updateSnapshot,
                }).run();
        }
    }

    static async userHallOfFameData(filters: SearchType, userId?: number) {
        const { search = "" } = filters;
        const mediaTypes = Object.values(MediaType);

        const sorting = resolveSorting(
            filters.sorting,
            ["normalized", "profile", "achievements", "rare", "ultra", ...mediaTypes] as const,
            "normalized",
        );

        const { page, perPage, offset, limit } = resolvePagination({
            page: filters.page,
            defaultPerPage: 10,
            perPage: filters.perPage,
        });

        const achievementCounts = getDbClient()
            .select({
                userId: userAchievement.userId,
                totalUnlocked: count().as("total_unlocked"),
                rareUnlocked: sql<number>`SUM(CASE WHEN ${achievement.rarity} > 0
                    AND ${achievement.rarity} < ${RARE_RARITY_THRESHOLD} THEN 1 ELSE 0 END)`.as("rare_unlocked"),
                ultraRareUnlocked: sql<number>`SUM(CASE WHEN ${achievement.rarity} > 0
                    AND ${achievement.rarity} < ${ULTRA_RARE_RARITY_THRESHOLD} THEN 1 ELSE 0 END)`.as("ultra_rare_unlocked"),
            }).from(userAchievement)
            .innerJoin(achievement, eq(userAchievement.achievementId, achievement.id))
            .leftJoin(userMediaSettings, and(
                eq(userMediaSettings.userId, userAchievement.userId),
                eq(userMediaSettings.mediaType, achievement.mediaType),
            )).where(and(
                eq(userAchievement.completed, true),
                or(isNull(achievement.mediaType), eq(userMediaSettings.active, true)),
            )).groupBy(userAchievement.userId)
            .as("achievement_counts");

        const maxTimePerMedia = getDbClient()
            .select({
                mediaType: userMediaSettings.mediaType,
                maxTime: sql<number>`max(${userMediaSettings.timeSpent})`.as("max_time"),
            }).from(userMediaSettings)
            .where(eq(userMediaSettings.active, true))
            .groupBy(userMediaSettings.mediaType)
            .as("max_time_per_media");

        const umsAlias = alias(userMediaSettings, "ums");

        // Dynamically create normalized score columns
        const normalizedScoreColumns: Record<string, SQL.Aliased<number>> = {};
        mediaTypes.forEach((mt) => {
            normalizedScoreColumns[`${mt}Score`] = sql<number>`sum(
                CASE
                    WHEN ${umsAlias.mediaType} = ${mt} AND ${umsAlias.active} = 1 AND ${maxTimePerMedia.maxTime} > 0
                    THEN CAST(${umsAlias.timeSpent} AS REAL) / ${maxTimePerMedia.maxTime}
                ELSE 0
            END)`.as(`${mt}_score`)
        });

        // Dynamically construct sum expression for `total_score`
        const totalScoreSumExpression = mediaTypes.map((mt) =>
            sql`
                CASE 
                    WHEN ${umsAlias.mediaType} = ${mt} AND ${umsAlias.active} = 1 AND ${maxTimePerMedia.maxTime} > 0 
                    THEN CAST(${umsAlias.timeSpent} AS REAL) / ${maxTimePerMedia.maxTime} 
                ELSE 0 
                END
            `,
        ).reduce((acc, curr) => sql`${acc} + ${curr}`);

        const baseQuery = getDbClient()
            .select({
                id: user.id,
                name: user.name,
                image: user.image,
                privacy: user.privacy,
                ...normalizedScoreColumns,
                totalScore: sql<number>`sum(${totalScoreSumExpression})`.as("total_score"),
                rareUnlocked: sql<number>`COALESCE(${achievementCounts.rareUnlocked}, 0)`.as("rare_unlocked"),
                totalUnlocked: sql<number>`COALESCE(${achievementCounts.totalUnlocked}, 0)`.as("total_unlocked"),
                ultraRareUnlocked: sql<number>`COALESCE(${achievementCounts.ultraRareUnlocked}, 0)`.as("ultra_rare_unlocked"),
                totalTime: sql<number>`sum(CASE WHEN ${umsAlias.active} = 1 THEN ${umsAlias.timeSpent} ELSE 0 END)`.as("total_time"),
            }).from(user)
            .innerJoin(umsAlias, eq(user.id, umsAlias.userId))
            .leftJoin(maxTimePerMedia, eq(umsAlias.mediaType, maxTimePerMedia.mediaType))
            .leftJoin(achievementCounts, eq(user.id, achievementCounts.userId))
            .groupBy(user.id, user.name, user.image)
            .as("base_sub");

        // Dynamically construct Ranking window functions
        const rankColumns: Record<string, SQL.Aliased> = {};
        mediaTypes.forEach((mt) => {
            const scoreCol = baseQuery[`${mt}Score` as keyof typeof baseQuery];
            rankColumns[`${mt}Rank`] = sql`row_number() OVER (ORDER BY ${scoreCol} DESC)`.as(`${mt}_rank`);
        });

        const allUsersRanked = getDbClient().$with("all_users_ranked").as(
            getDbClient().select({
                id: baseQuery.id,
                name: baseQuery.name,
                image: baseQuery.image,
                privacy: baseQuery.privacy,
                totalTime: baseQuery.totalTime,
                totalScore: baseQuery.totalScore,
                rareUnlocked: baseQuery.rareUnlocked,
                totalUnlocked: baseQuery.totalUnlocked,
                ultraRareUnlocked: baseQuery.ultraRareUnlocked,
                ...mediaTypes.reduce((acc, mt) => {
                    const scoreKey = `${mt}Score` as keyof typeof baseQuery;
                    acc[scoreKey] = baseQuery[scoreKey];
                    return acc;
                }, {} as Record<string, any>),
                totalRank: sql`row_number() OVER (ORDER BY ${baseQuery.totalScore} DESC)`.as("total_rank"),
                totalRankTime: sql`row_number() OVER (ORDER BY ${baseQuery.totalTime} DESC)`.as("total_rank_time"),
                achievementsRank: sql<number>`row_number() OVER (
                    ORDER BY ${baseQuery.totalUnlocked} DESC, ${baseQuery.id}
                )`.as("achievements_rank"),
                rareRank: sql<number>`row_number() OVER (
                    ORDER BY ${baseQuery.rareUnlocked} DESC, ${baseQuery.totalUnlocked} DESC, ${baseQuery.id}
                )`.as("rare_rank"),
                ultraRank: sql<number>`row_number() OVER (
                    ORDER BY ${baseQuery.ultraRareUnlocked} DESC, ${baseQuery.totalUnlocked} DESC, ${baseQuery.id}
                )`.as("ultra_rank"),
                ...rankColumns,
            }).from(baseQuery),
        );

        // Determine Sorting Column
        let orderByColumn: any;
        let rankSelectionColName: string;
        if (sorting === "normalized") {
            orderByColumn = allUsersRanked.totalRank;
            rankSelectionColName = "totalRank";
        }
        else if (sorting === "profile") {
            orderByColumn = allUsersRanked.totalRankTime;
            rankSelectionColName = "totalRankTime";
        }
        else {
            const rankCol = allUsersRanked[`${sorting}Rank` as keyof typeof allUsersRanked];
            orderByColumn = rankCol;
            rankSelectionColName = `${sorting}Rank`;
        }

        const rankedPage = getDbClient()
            .$with("ranked_page").as(
                getDbClient()
                    .select({ id: allUsersRanked.id })
                    .from(allUsersRanked)
                    .where(search ? sql`lower(${allUsersRanked.name}) LIKE lower(${`%${search}%`})` : undefined)
                    .orderBy(orderByColumn)
                    .limit(limit)
                    .offset(offset),
            );

        // Get Total Count for Pagination
        const totalCounter = getDbClient()
            .select({ count: count() })
            .from(user)
            .where(and(
                search ? sql`lower(${user.name}) LIKE lower(${`%${search}%`})` : undefined,
                exists(getDbClient()
                    .select({ id: userMediaSettings.id })
                    .from(userMediaSettings)
                    .where(eq(userMediaSettings.userId, user.id))),
            ));

        const totalResult = totalCounter.get();
        const total = totalResult?.count ?? 0;
        const pages = Math.ceil(total / perPage);

        // Reuse the rankings for the page and the viewer, including viewers outside the current page/search.
        const rankedResults = getDbClient()
            .with(allUsersRanked, rankedPage)
            .select()
            .from(allUsersRanked)
            .leftJoin(rankedPage, eq(allUsersRanked.id, rankedPage.id))
            .where(or(isNotNull(rankedPage.id), userId !== undefined ? eq(allUsersRanked.id, userId) : undefined))
            .orderBy(orderByColumn)
            .all();

        const rankedUsers = rankedResults.filter(row => row.ranked_page !== null).map(row => row.all_users_ranked);
        const currentUserRankData = rankedResults.find(row => row.all_users_ranked.id === userId)?.all_users_ranked;

        // Add user settings to map
        const userIds = rankedUsers.map((u) => u.id);
        const allSettings = await getDbClient()
            .select()
            .from(userMediaSettings)
            .where(inArray(userMediaSettings.userId, userIds));

        const userSettingsMap = new Map<number, { mediaType: MediaType, active: boolean, timeSpent: number }[]>();
        for (const setting of getPublishedMediaSettings(allSettings)) {
            if (!userSettingsMap.has(setting.userId)) {
                userSettingsMap.set(setting.userId, []);
            }

            userSettingsMap.get(setting.userId)!.push({
                active: setting.active,
                mediaType: setting.mediaType,
                timeSpent: setting.timeSpent,
            });
        }

        // Get Media Type Counts
        const mediaTypeCountsResult = await getDbClient()
            .select({
                mediaType: userMediaSettings.mediaType,
                activeUsers: sql<number>`count(${userMediaSettings.userId})`,
            })
            .from(userMediaSettings)
            .where(and(gt(userMediaSettings.timeSpent, 0), eq(userMediaSettings.active, true)),
            )
            .groupBy(userMediaSettings.mediaType);

        const mediaTypeCountMap = new Map<MediaType, number>();
        mediaTypeCountsResult.forEach((row) => {
            if (row.mediaType) {
                mediaTypeCountMap.set(row.mediaType, row.activeUsers);
            }
        });

        let currentUserActiveSettings: Set<MediaType> = new Set();
        if (userId) {
            // Get Current User's Active Media Settings
            const settings = await this.userActiveMediaSettings(userId);
            currentUserActiveSettings = new Set(settings.map((s) => s.mediaType));
        }

        return {
            mediaTypes,
            rankedUsers,
            userSettingsMap,
            mediaTypeCountMap,
            rankSelectionColName,
            currentUserActiveSettings,
            currentUserRankData: currentUserRankData!,
            page, pages, total,
        };
    }

    static updateAllUsersPreComputedStats(mediaType: MediaType, userStats: UserMediaStats[]) {
        const tx = getDbClient();

        for (const stats of userStats) {
            tx
                .update(userMediaSettings)
                .set({ ...stats, mediaType })
                .where(and(eq(userMediaSettings.userId, stats.userId), eq(userMediaSettings.mediaType, mediaType))).run();
        }
    }

    static async getAggregatedMediaStats({ userId, mediaType }: { userId?: number, mediaType: MediaType }) {
        const conditions = [eq(userMediaSettings.active, true), eq(userMediaSettings.mediaType, mediaType)];
        if (userId) conditions.push(eq(userMediaSettings.userId, userId));

        const stats = getDbClient()
            .select({
                totalEntries: sum(userMediaSettings.totalEntries).mapWith(Number),
                totalRedo: sum(userMediaSettings.totalRedo).mapWith(Number),
                timeSpentHours: sql`SUM(${userMediaSettings.timeSpent}) / 60.0`.mapWith(Number),
                totalRated: sum(userMediaSettings.entriesRated).mapWith(Number),
                sumOfAllRatings: sum(userMediaSettings.sumEntriesRated).mapWith(Number),
                totalFavorites: sum(userMediaSettings.entriesFavorites).mapWith(Number),
                totalComments: sum(userMediaSettings.entriesCommented).mapWith(Number),
                totalSpecific: sum(userMediaSettings.totalSpecific).mapWith(Number),
            })
            .from(userMediaSettings)
            .where(and(...conditions))
            .get();

        if (!stats) {
            throw new Error("No stats found");
        }

        const statusCountsResult = await getDbClient()
            .select({ statusCounts: userMediaSettings.statusCounts })
            .from(userMediaSettings)
            .where(and(...conditions));

        const totalStatusCounts = statusCountsResult.reduce((acc: Record<string, number>, setting) => {
            for (const [status, count] of Object.entries(setting.statusCounts)) {
                acc[status] = (acc[status] || 0) + count;
            }
            return acc;
        }, {});

        const statusesCounts = Object
            .entries(totalStatusCounts)
            .map(([status, count]) => ({ name: status, value: count }));

        return {
            statusesCounts,
            totalRedo: stats.totalRedo ?? 0,
            totalRated: stats.totalRated ?? 0,
            totalEntries: stats.totalEntries ?? 0,
            totalComments: stats.totalComments ?? 0,
            totalSpecific: stats.totalSpecific ?? 0,
            timeSpentHours: stats.timeSpentHours ?? 0,
            totalFavorites: stats.totalFavorites ?? 0,
            timeSpentDays: (stats.timeSpentHours ?? 0) / 24,
            avgRated: (!stats.totalRated || stats.totalRated === 0) ? null : ((stats.sumOfAllRatings ?? 0) / stats.totalRated),
        };
    }

    static async getPreComputedStatsSummary({ userId }: { userId?: number }) {
        const conditions: SQL[] = [eq(userMediaSettings.active, true)];
        if (userId) conditions.push(eq(userMediaSettings.userId, userId));
        const activeSettings = and(...conditions);

        const preComputedStats = getDbClient()
            .select({
                totalRedo: sum(userMediaSettings.totalRedo).mapWith(Number),
                distinctMediaTypes: countDistinct(userMediaSettings.mediaType),
                totalRated: sum(userMediaSettings.entriesRated).mapWith(Number),
                totalEntries: sum(userMediaSettings.totalEntries).mapWith(Number),
                totalComments: sum(userMediaSettings.entriesCommented).mapWith(Number),
                totalFavorites: sum(userMediaSettings.entriesFavorites).mapWith(Number),
                sumOfAllRatings: sum(userMediaSettings.sumEntriesRated).mapWith(Number),
                totalHours: sql<number>`sum(${userMediaSettings.timeSpent}) / 60.0`.mapWith(Number),
            })
            .from(userMediaSettings)
            .where(activeSettings)
            .get();

        if (!preComputedStats) throw new Error("No stats found");

        const mediaBreakdown = await getDbClient()
            .select({
                mediaType: userMediaSettings.mediaType,
                activeUsers: countDistinct(userMediaSettings.userId),
                totalRedo: sum(userMediaSettings.totalRedo).mapWith(Number),
                totalRated: sum(userMediaSettings.entriesRated).mapWith(Number),
                totalEntries: sum(userMediaSettings.totalEntries).mapWith(Number),
                sumOfRatings: sum(userMediaSettings.sumEntriesRated).mapWith(Number),
                totalComments: sum(userMediaSettings.entriesCommented).mapWith(Number),
                totalFavorites: sum(userMediaSettings.entriesFavorites).mapWith(Number),
                timeSpentHours: sql`sum(${userMediaSettings.timeSpent}) / 60.0`.mapWith(Number),
                totalEntriesNoPlan: sql<number>`
                    SUM(${userMediaSettings.totalEntries} - COALESCE(json_extract(${userMediaSettings.statusCounts}, ${`$."${Status.PLANNED}"`}), 0))`
                    .mapWith(Number),
            })
            .from(userMediaSettings)
            .where(activeSettings)
            .groupBy(userMediaSettings.mediaType);

        const mediaTimeDistribution = mediaBreakdown.map(({ mediaType, timeSpentHours }) => ({
            name: mediaType,
            value: timeSpentHours ?? 0,
        }));

        let totalUsers = 0;
        if (!userId) {
            totalUsers = getDbClient()
                .select({ count: count() })
                .from(user)
                .get()?.count ?? 0;
        }

        return {
            totalUsers,
            mediaBreakdown,
            mediaTimeDistribution,
            preComputedStats: {
                totalRedo: preComputedStats?.totalRedo ?? 0,
                totalRated: preComputedStats?.totalRated ?? 0,
                totalHours: preComputedStats?.totalHours ?? 0,
                totalEntries: preComputedStats?.totalEntries ?? 0,
                totalComments: preComputedStats?.totalComments ?? 0,
                totalFavorites: preComputedStats?.totalFavorites ?? 0,
                sumOfAllRatings: preComputedStats?.sumOfAllRatings ?? 0,
                distinctMediaTypes: preComputedStats?.distinctMediaTypes ?? 0,
            },
        };
    }
}
