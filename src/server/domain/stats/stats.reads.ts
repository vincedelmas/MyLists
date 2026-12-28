import {getSqliteClient} from "@/server/database/sqlite";
import {getImageUrl} from "@/server/core/images/image-url";
import {getDbClient} from "@/server/database/async-storage";
import {getMediaModule} from "@/server/domain/media/media.registries";
import type {AdvancedMediaStats} from "@/server/domain/stats/stats.types";
import {resolvePagination, resolveSorting} from "@/server/database/pagination";
import {getPublishedMediaSettings} from "@/shared/utils/media/list-activation";
import {and, count, eq, inArray, isNull, or, SQL, sql, sum} from "drizzle-orm";
import * as achievementReads from "@/server/domain/achievements/achievements.reads";
import * as updateHistoryReads from "@/server/domain/tracking/update-history.reads";
import {MediaType, PrivacyType, RatingSystemType, Status} from "@/shared/utils/enums";
import * as monthlyActivityReads from "@/server/domain/tracking/monthly-activity.reads";
import {RARE_RARITY_THRESHOLD, ULTRA_RARE_RARITY_THRESHOLD} from "@/shared/utils/achievements";
import {achievement, user, userAchievement, userMediaSettings} from "@/server/database/schema";
import {HALL_OF_FAME_SORT_KEYS, type HallOfFameSearch, type StatsActiveTab} from "@/shared/schemas/stats.schema";


const userActiveMediaSettings = (userId: number) => {
    return getDbClient()
        .select()
        .from(userMediaSettings)
        .where(and(eq(userMediaSettings.userId, userId), eq(userMediaSettings.active, true)))
        .all();
};


export const getAggregatedMediaStats = ({ userId, mediaType }: { userId?: number; mediaType: MediaType }) => {
    const conditions = [eq(userMediaSettings.active, true), eq(userMediaSettings.mediaType, mediaType)];
    if (userId) conditions.push(eq(userMediaSettings.userId, userId));

    const rows = getDbClient()
        .select({
            timeSpent: userMediaSettings.timeSpent,
            totalRedo: userMediaSettings.totalRedo,
            entriesRated: userMediaSettings.entriesRated,
            totalEntries: userMediaSettings.totalEntries,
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
        timeSpentHours,
        totalFavorites,
        avgRated: totalRated === 0 ? null : sumOfAllRatings / totalRated,
    };
};


export const getPreComputedStatsSummary = ({ userId }: { userId?: number }) => {
    const conditions: SQL[] = [eq(userMediaSettings.active, true)];
    if (userId) conditions.push(eq(userMediaSettings.userId, userId));
    const activeSettings = and(...conditions);

    const mediaBreakdown = getDbClient()
        .select({
            mediaType: userMediaSettings.mediaType,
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
        .groupBy(userMediaSettings.mediaType)
        .all();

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
        totalHours += row.timeSpentHours;
        totalEntries += row.totalEntries ?? 0;
        totalComments += row.totalComments ?? 0;
        totalFavorites += row.totalFavorites ?? 0;
        sumOfAllRatings += row.sumOfRatings ?? 0;
    }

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
        preComputedStats: {
            totalRedo,
            totalRated,
            totalHours,
            totalEntries,
            totalComments,
            totalFavorites,
            sumOfAllRatings,
        },
    };
};


export const queryHallOfFameData = (filters: HallOfFameSearch, userId?: number) => {
    const search = (filters.search ?? "").toLowerCase();
    const mediaTypes = Object.values(MediaType);

    const sorting = resolveSorting(filters.sorting, HALL_OF_FAME_SORT_KEYS, "normalized");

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
        currentUserRankData,
        page, pages, total,
    };
};


export const userHallOfFameData = (filters: HallOfFameSearch, userId?: number) => {
    const {
        mediaTypes,
        currentUserRankData,
        mediaTypeCountMap,
        currentUserActiveSettings,
        rankedUsers,
        userSettingsMap,
        rankSelectionColName,
        page, pages, total,
    } = queryHallOfFameData(filters, userId);

    const userRanks = [];
    for (const mediaType of mediaTypes) {
        let percent: number | null = null;
        const rank = currentUserRankData?.[`${mediaType}Rank`] ?? null;
        const mtCount = mediaTypeCountMap.get(mediaType) ?? 0;
        const active = currentUserActiveSettings.has(mediaType);

        if (rank !== null && active) {
            if (mtCount === 0) {
                percent = null;
            }
            else if (mtCount === 1 && rank === 1) {
                percent = 100;
            }
            else if (rank > mtCount) {
                percent = null;
            }
            else {
                percent = (rank / mtCount) * 100;
            }
        }

        userRanks.push({ rank, active, mediaType, percent });
    }

    const items = rankedUsers.map((row) => ({
        id: row.id,
        name: row.name,
        image: row.image,
        privacy: row.privacy,
        totalTime: row.totalTime,
        rareUnlocked: row.rareUnlocked,
        totalUnlocked: row.totalUnlocked,
        ultraRareUnlocked: row.ultraRareUnlocked,
        settings: userSettingsMap.get(row.id) ?? [],
        rank: row[rankSelectionColName as keyof typeof row] as number,
    }));

    return { items, page, pages, total, userRanks };
};


const getComputedStatsSummary = ({ userId }: { userId?: number }) => {
    const { totalUsers, mediaBreakdown, preComputedStats } = getPreComputedStatsSummary({ userId });
    const { totalRedo, totalRated, totalHours, totalEntries, totalComments, totalFavorites, sumOfAllRatings } = preComputedStats;

    const totalEntriesNoPlan = mediaBreakdown.reduce((total, media) => total + media.totalEntriesNoPlan, 0);

    const avgRated = (totalRated === 0) ? null : (sumOfAllRatings / totalRated);
    const percentRated = (totalEntriesNoPlan === 0) ? null : (totalRated / totalEntriesNoPlan) * 100;

    const mediaBreakdownWithRatios = mediaBreakdown.map((media) => {
        const totalRatedForMedia = media.totalRated ?? 0;
        const totalEntriesForMedia = media.totalEntries ?? 0;
        const totalEntriesNoPlanForMedia = media.totalEntriesNoPlan;

        return {
            mediaType: media.mediaType,
            totalEntries: totalEntriesForMedia,
            timeSpentHours: media.timeSpentHours,
            avgRating: totalRatedForMedia === 0 ? null : (media.sumOfRatings ?? 0) / totalRatedForMedia,
            ratingCoverage: totalEntriesNoPlanForMedia === 0 ? null : (totalRatedForMedia / totalEntriesNoPlanForMedia) * 100,
        };
    });

    return {
        avgRated,
        totalRedo,
        totalRated,
        percentRated,
        totalEntries,
        totalComments,
        totalFavorites,
        totalEntriesNoPlan,
        totalHours: totalHours,
        totalDays: totalHours / 24,
        mediaBreakdown: mediaBreakdownWithRatios,
        mediaTypes: mediaBreakdown.map((d) => d.mediaType),
        ...(userId ? {} : { totalUsers }),
    };
};


const getAdvancedSummaryStats = (userId?: number) => {
    const activityScope = userId === undefined ? { excludeBulkImports: true } : { userId };
    const achievementStats = achievementReads.countUnlockedAndRareAchievements(userId);
    const preComputedStats = getComputedStatsSummary({ userId });
    const activityByMonth = monthlyActivityReads.getActivityStatsByMonth(activityScope);
    const updateFingerprint = updateHistoryReads.getMediaUpdateFingerprint(activityScope);
    const tagCounts = preComputedStats.mediaTypes.map(mediaType =>
        getMediaModule(mediaType).statistics.computeTotalTags(userId),
    );

    return {
        ...preComputedStats,
        activityByMonth,
        updateFingerprint,
        unlockedAchievements: achievementStats.unlocked,
        rareAchievements: achievementStats.rare,
        totalTags: tagCounts.reduce((sum, count) => sum + count, 0),
    };
};


const getAdvancedMediaStats = (mediaType: MediaType, userId?: number) => {
    const mediaStatistics = getMediaModule(mediaType).statistics;

    const activityScope = userId === undefined
        ? { mediaType, excludeBulkImports: true }
        : { mediaType, userId };

    const preComputedMediaStats = getAggregatedMediaStats({ userId, mediaType });
    const activityByMonth = monthlyActivityReads.getActivityStatsByMonth(activityScope);
    const updateFingerprint = updateHistoryReads.getMediaUpdateFingerprint(activityScope);
    const specificMediaStats = mediaStatistics.calculateAdvancedMediaStats(preComputedMediaStats.avgRated, userId);

    return {
        ...preComputedMediaStats,
        activityByMonth,
        updateFingerprint,
        specificMediaStats,
    };
};


export const userPreComputedStatsSummary = (userId: number) => {
    const { mediaBreakdown: _mediaBreakdown, ...summary } = getComputedStatsSummary({ userId });
    return summary;
};


export const userPerMediaSummaryStats = (userId: number) => {
    const activeSettings = userActiveMediaSettings(userId);

    const data = [];
    for (const setting of activeSettings) {
        const statusList = Object.entries(setting.statusCounts)
            .map(([status, count]) => ({
                status: status as Status,
                count,
                percent: setting.totalEntries === 0 ? 0 : (count / setting.totalEntries) * 100,
            }));

        data.push({
            statusList,
            mediaType: setting.mediaType,
            noData: setting.totalEntries === 0,
            totalEntries: setting.totalEntries,
            timeSpentDays: setting.timeSpent / 1440,
            avgRated: setting.entriesRated === 0
                ? null
                : setting.sumEntriesRated / setting.entriesRated,
        });
    }

    return data;
};


export const userAdvancedSummaryStats = (userId: number) => getAdvancedSummaryStats(userId);
export const userAdvancedMediaStats = (userId: number, mediaType: MediaType) => getAdvancedMediaStats(mediaType, userId);
export const platformAdvancedStatsSummary = () => getAdvancedSummaryStats();


export const getPlatformStatsData = (activeTab: StatsActiveTab) => {
    if (activeTab === "overview") {
        const platformStats = platformAdvancedStatsSummary();
        return {
            ...platformStats,
            mediaType: null,
            kind: "overview" as const,
            scope: "platform" as const,
            ratingSystem: RatingSystemType.SCORE,
            activatedMediaTypes: Object.values(MediaType),
        };
    }

    const mediaStats = getAdvancedMediaStats(activeTab);
    return {
        ...mediaStats,
        mediaType: activeTab,
        kind: "media" as const,
        scope: "platform" as const,
        ratingSystem: RatingSystemType.SCORE,
        activatedMediaTypes: Object.values(MediaType),
    } as AdvancedMediaStats;
};
