import {SearchType} from "@/lib/schemas";
import {DeltaStats} from "@/lib/types/stats.types";
import {MediaType, PrivacyType, Status} from "@/lib/utils/enums";
import {UserMediaStats} from "@/lib/types/user-media.types";
import {getImageUrl} from "@/lib/server/core/images/image-url";
import {getDbClient} from "@/lib/server/database/async-storage";
import {getSqliteClient} from "@/lib/server/database/sqlite";
import {getPublishedMediaSettings} from "@/lib/utils/media/list-activation";
import {resolvePagination, resolveSorting} from "@/lib/server/database/pagination";
import {RARE_RARITY_THRESHOLD, ULTRA_RARE_RARITY_THRESHOLD} from "@/lib/utils/achievements";
import {and, count, countDistinct, eq, inArray, isNull, or, SQL, sql, sum} from "drizzle-orm";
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
        const search = (filters.search ?? "").toLowerCase();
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

        const db = getDbClient();
        const sqlite = getSqliteClient(db);

        const userRows = sqlite
            .query("SELECT id, name, image, privacy FROM user")
            .values() as [number, string, string | null, PrivacyType][];

        const settingRows = sqlite
            .query("SELECT user_id, media_type, active, time_spent FROM user_media_settings")
            .values() as [number, MediaType, number, number][];

        const maxTimeByMedia = new Map<MediaType, number>();
        const mediaTypeCountMap = new Map<MediaType, number>();

        const settingsByUser = new Map<number, { userId: number; mediaType: MediaType; active: boolean; timeSpent: number }[]>();
        const currentUserActiveSettings = new Set<MediaType>();

        for (let i = 0; i < settingRows.length; i++) {
            const [uid, mt, activeNum, timeSpent] = settingRows[i]!;
            const active = activeNum === 1;

            let list = settingsByUser.get(uid);
            if (!list) {
                list = [];
                settingsByUser.set(uid, list);
            }
            list.push({ userId: uid, mediaType: mt, active, timeSpent });

            if (active) {
                if (timeSpent > (maxTimeByMedia.get(mt) ?? 0)) {
                    maxTimeByMedia.set(mt, timeSpent);
                }
                if (timeSpent > 0) {
                    mediaTypeCountMap.set(mt, (mediaTypeCountMap.get(mt) ?? 0) + 1);
                }
                if (uid === userId) {
                    currentUserActiveSettings.add(mt);
                }
            }
        }

        const fetchAchievementCounts = (targetUserIds?: number[]) => {
            if (targetUserIds && targetUserIds.length === 0) {
                return new Map<number, { totalUnlocked: number; rareUnlocked: number; ultraRareUnlocked: number }>();
            }
            const rows = db
                .select({
                    userId: userAchievement.userId,
                    totalUnlocked: count(),
                    rareUnlocked: sql<number>`COALESCE(SUM(CASE WHEN ${achievement.rarity} > 0
                        AND ${achievement.rarity} < ${RARE_RARITY_THRESHOLD} THEN 1 ELSE 0 END), 0)`,
                    ultraRareUnlocked: sql<number>`COALESCE(SUM(CASE WHEN ${achievement.rarity} > 0
                        AND ${achievement.rarity} < ${ULTRA_RARE_RARITY_THRESHOLD} THEN 1 ELSE 0 END), 0)`,
                })
                .from(userAchievement)
                .innerJoin(achievement, eq(userAchievement.achievementId, achievement.id))
                .leftJoin(userMediaSettings, and(
                    eq(userMediaSettings.userId, userAchievement.userId),
                    eq(userMediaSettings.mediaType, achievement.mediaType),
                ))
                .where(and(
                    eq(userAchievement.completed, true),
                    or(isNull(achievement.mediaType), eq(userMediaSettings.active, true)),
                    targetUserIds ? inArray(userAchievement.userId, targetUserIds) : undefined,
                ))
                .groupBy(userAchievement.userId)
                .all();

            return new Map(rows.map((row) => [row.userId, {
                totalUnlocked: row.totalUnlocked,
                rareUnlocked: row.rareUnlocked,
                ultraRareUnlocked: row.ultraRareUnlocked,
            }]));
        };

        const needsAllAchievements = sorting === "achievements" || sorting === "rare" || sorting === "ultra";
        const allAchievementCounts = needsAllAchievements ? fetchAchievementCounts() : null;

        type UserEntry = {
            id: number;
            name: string;
            image: string | null;
            privacy: PrivacyType;
            totalTime: number;
            totalScore: number;
            rareUnlocked: number;
            totalUnlocked: number;
            ultraRareUnlocked: number;
            scores: Record<MediaType, number>;
        };

        const entries: UserEntry[] = [];
        let currentUserEntry: UserEntry | undefined;

        for (let i = 0; i < userRows.length; i++) {
            const [id, name, image, privacy] = userRows[i]!;
            const userSettings = settingsByUser.get(id);
            if (!userSettings) continue;

            const scores = {
                [MediaType.SERIES]: 0,
                [MediaType.ANIME]: 0,
                [MediaType.MOVIES]: 0,
                [MediaType.BOOKS]: 0,
                [MediaType.GAMES]: 0,
                [MediaType.MANGA]: 0,
            } as Record<MediaType, number>;

            let totalTime = 0;
            let totalScore = 0;
            for (let j = 0; j < userSettings.length; j++) {
                const s = userSettings[j]!;
                if (!s.active) continue;
                totalTime += s.timeSpent;
                const maxTime = maxTimeByMedia.get(s.mediaType) ?? 0;
                if (maxTime > 0) {
                    const score = s.timeSpent / maxTime;
                    scores[s.mediaType] += score;
                    totalScore += score;
                }
            }

            const ach = allAchievementCounts?.get(id);
            const entry: UserEntry = {
                id,
                name,
                image,
                privacy,
                totalTime,
                totalScore,
                scores,
                rareUnlocked: ach?.rareUnlocked ?? 0,
                totalUnlocked: ach?.totalUnlocked ?? 0,
                ultraRareUnlocked: ach?.ultraRareUnlocked ?? 0,
            };
            entries.push(entry);
            if (id === userId) currentUserEntry = entry;
        }

        const rankSelectionColName = sorting === "normalized"
            ? "totalRank"
            : sorting === "profile"
                ? "totalRankTime"
                : `${sorting}Rank`;

        const compareBySort = (a: UserEntry, b: UserEntry) => {
            if (sorting === "normalized") return (b.totalScore - a.totalScore) || (a.id - b.id);
            if (sorting === "profile") return (b.totalTime - a.totalTime) || (a.id - b.id);
            if (sorting === "achievements") return (b.totalUnlocked - a.totalUnlocked) || (a.id - b.id);
            if (sorting === "rare") return (b.rareUnlocked - a.rareUnlocked) || (b.totalUnlocked - a.totalUnlocked) || (a.id - b.id);
            if (sorting === "ultra") return (b.ultraRareUnlocked - a.ultraRareUnlocked) || (b.totalUnlocked - a.totalUnlocked) || (a.id - b.id);
            return (b.scores[sorting] - a.scores[sorting]) || (a.id - b.id);
        };

        entries.sort(compareBySort);

        const pageItems: Array<{ entry: UserEntry; rank: number }> = [];
        let total = 0;
        let currentUserSortedRank = 0;
        for (let i = 0; i < entries.length; i++) {
            const entry = entries[i]!;
            if (userId !== undefined && entry.id === userId) {
                currentUserSortedRank = i + 1;
            }
            if (search && !entry.name.toLowerCase().includes(search)) continue;
            if (total >= offset && pageItems.length < limit) {
                pageItems.push({ entry, rank: i + 1 });
            }
            total++;
        }

        const pages = Math.ceil(total / perPage);

        const pageAchievementCounts = allAchievementCounts ?? fetchAchievementCounts(pageItems.map(({ entry }) => entry.id));

        const rankedUsers = pageItems.map(({ entry, rank }) => {
            const ach = pageAchievementCounts.get(entry.id);
            return {
                id: entry.id,
                name: entry.name,
                image: entry.image === null ? null : getImageUrl("profile-covers", entry.image),
                privacy: entry.privacy,
                totalTime: entry.totalTime,
                rareUnlocked: ach?.rareUnlocked ?? 0,
                totalUnlocked: ach?.totalUnlocked ?? 0,
                ultraRareUnlocked: ach?.ultraRareUnlocked ?? 0,
                [rankSelectionColName]: rank,
            } as Record<string, unknown> & {
                id: number;
                name: string;
                image: string | null;
                privacy: PrivacyType;
                totalTime: number;
                rareUnlocked: number;
                totalUnlocked: number;
                ultraRareUnlocked: number;
            };
        });

        let currentUserRankData: Record<string, number> | undefined;
        if (currentUserEntry) {
            const ranks: Record<string, number> = {
                id: currentUserEntry.id,
                [rankSelectionColName]: currentUserSortedRank,
            };
            for (const mt of mediaTypes) {
                const myScore = currentUserEntry.scores[mt];
                const myId = currentUserEntry.id;
                let rank = 1;
                for (let i = 0; i < entries.length; i++) {
                    const other = entries[i]!;
                    const s = other.scores[mt];
                    if (s > myScore || (s === myScore && other.id < myId)) {
                        rank++;
                    }
                }
                ranks[`${mt}Rank`] = rank;
            }
            currentUserRankData = ranks;
        }

        const userSettingsMap = new Map<number, { mediaType: MediaType; active: boolean; timeSpent: number }[]>();
        for (const { entry } of pageItems) {
            const raw = settingsByUser.get(entry.id);
            if (!raw) continue;
            userSettingsMap.set(
                entry.id,
                getPublishedMediaSettings(raw)
                    .map((setting) => ({
                        active: setting.active,
                        mediaType: setting.mediaType,
                        timeSpent: setting.timeSpent,
                    }))
                    .sort((a, b) => (a.mediaType < b.mediaType ? -1 : a.mediaType > b.mediaType ? 1 : 0)),
            );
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
        if (userStats.length === 0) return;

        const sqlite = getSqliteClient(getDbClient());
        const stmt = sqlite.prepare(`
            UPDATE user_media_settings
            SET time_spent = ?,
                total_entries = ?,
                total_redo = ?,
                entries_rated = ?,
                sum_entries_rated = ?,
                entries_commented = ?,
                entries_favorites = ?,
                total_specific = ?,
                status_counts = ?
            WHERE user_id = ? AND media_type = ?
              AND (
                time_spent IS NOT ?
                OR total_entries IS NOT ?
                OR total_redo IS NOT ?
                OR entries_rated IS NOT ?
                OR sum_entries_rated IS NOT ?
                OR entries_commented IS NOT ?
                OR entries_favorites IS NOT ?
                OR total_specific IS NOT ?
                OR status_counts IS NOT ?
              )
        `);

        try {
            for (let i = 0; i < userStats.length; i++) {
                const s = userStats[i]!;
                const statusCountsJson = JSON.stringify(s.statusCounts);
                stmt.run(
                    s.timeSpent,
                    s.totalEntries,
                    s.totalRedo,
                    s.entriesRated,
                    s.sumEntriesRated,
                    s.entriesCommented,
                    s.entriesFavorites,
                    s.totalSpecific,
                    statusCountsJson,
                    s.userId,
                    mediaType,
                    s.timeSpent,
                    s.totalEntries,
                    s.totalRedo,
                    s.entriesRated,
                    s.sumEntriesRated,
                    s.entriesCommented,
                    s.entriesFavorites,
                    s.totalSpecific,
                    statusCountsJson,
                );
            }
        }
        finally {
            stmt.finalize();
        }
    }

    static async getAggregatedMediaStats({ userId, mediaType }: { userId?: number, mediaType: MediaType }) {
        const conditions = [eq(userMediaSettings.active, true), eq(userMediaSettings.mediaType, mediaType)];
        if (userId) conditions.push(eq(userMediaSettings.userId, userId));

        const rows = getDbClient()
            .select({
                timeSpent: userMediaSettings.timeSpent,
                totalRedo: userMediaSettings.totalRedo,
                entriesRated: userMediaSettings.entriesRated,
                totalEntries: userMediaSettings.totalEntries,
                totalSpecific: userMediaSettings.totalSpecific,
                statusCounts: userMediaSettings.statusCounts,
                sumEntriesRated: userMediaSettings.sumEntriesRated,
                entriesCommented: userMediaSettings.entriesCommented,
                entriesFavorites: userMediaSettings.entriesFavorites,
            })
            .from(userMediaSettings)
            .where(and(...conditions))
            .all();

        let totalEntries = 0;
        let totalRedo = 0;
        let timeSpent = 0;
        let totalRated = 0;
        let sumOfAllRatings = 0;
        let totalFavorites = 0;
        let totalComments = 0;
        let totalSpecific = 0;
        const totalStatusCounts: Record<string, number> = {};

        for (let i = 0; i < rows.length; i++) {
            const row = rows[i]!;
            totalEntries += row.totalEntries;
            totalRedo += row.totalRedo;
            timeSpent += row.timeSpent;
            totalRated += row.entriesRated;
            sumOfAllRatings += row.sumEntriesRated;
            totalFavorites += row.entriesFavorites;
            totalComments += row.entriesCommented;
            totalSpecific += row.totalSpecific;

            for (const [status, count] of Object.entries(row.statusCounts)) {
                totalStatusCounts[status] = (totalStatusCounts[status] || 0) + count;
            }
        }

        const timeSpentHours = timeSpent / 60;
        const statusesCounts = Object
            .entries(totalStatusCounts)
            .map(([status, count]) => ({ name: status, value: count }));

        return {
            statusesCounts,
            totalRedo,
            totalRated,
            totalEntries,
            totalComments,
            totalSpecific,
            timeSpentHours,
            totalFavorites,
            timeSpentDays: timeSpentHours / 24,
            avgRated: totalRated === 0 ? null : sumOfAllRatings / totalRated,
        };
    }

    static async getPreComputedStatsSummary({ userId }: { userId?: number }) {
        const conditions: SQL[] = [eq(userMediaSettings.active, true)];
        if (userId) conditions.push(eq(userMediaSettings.userId, userId));
        const activeSettings = and(...conditions);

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

        let totalRedo = 0;
        let totalRated = 0;
        let totalHours = 0;
        let totalEntries = 0;
        let totalComments = 0;
        let totalFavorites = 0;
        let sumOfAllRatings = 0;

        for (const row of mediaBreakdown) {
            totalRedo += row.totalRedo ?? 0;
            totalRated += row.totalRated ?? 0;
            totalHours += row.timeSpentHours ?? 0;
            totalEntries += row.totalEntries ?? 0;
            totalComments += row.totalComments ?? 0;
            totalFavorites += row.totalFavorites ?? 0;
            sumOfAllRatings += row.sumOfRatings ?? 0;
        }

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
                totalRedo,
                totalRated,
                totalHours,
                totalEntries,
                totalComments,
                totalFavorites,
                sumOfAllRatings,
                distinctMediaTypes: mediaBreakdown.length,
            },
        };
    }
}
