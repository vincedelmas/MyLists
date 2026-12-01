import {MediaType} from "@/lib/utils/enums";
import type {SearchType} from "@/lib/schemas";
import {logger} from "@/lib/server/core/logger";
import {FormattedError} from "@/lib/utils/error-classes";
import {withTransaction} from "@/lib/server/database/async-storage";
import {StatsService} from "@/lib/server/domain/stats/stats.service";
import {AccountService} from "@/lib/server/domain/account/account.service";
import {getMcpConnectedUsers} from "@/lib/server/domain/mcp/mcp.repository";
import {MediaStatsRegistry} from "@/lib/server/domain/media/media.registries";
import {AdminBookMergeRepository} from "@/lib/server/domain/admin/admin-book-merge.repository";
import {AdminUsersRepository} from "@/lib/server/domain/admin/admin-users.repository";
import {saveImageFromUrl, saveUploadedImage} from "@/lib/server/core/images/image-saver";
import {AdminCoversRepository} from "@/lib/server/domain/admin/admin-covers.repository";
import {getServerMediaDefinition} from "@/lib/media-definitions/definition.registry.server";
import {AdminAnalyticsRepository} from "@/lib/server/domain/admin/admin-analytics.repository";
import {AdminMonitoringRepository} from "@/lib/server/domain/admin/admin-monitoring.repository";
import {flushProviderApiRedisRollups, getProviderApiRedisSnapshot} from "@/lib/server/core/api-monitoring";
import {AdminApiMonitoringParams, AdminBookMergeResult, AdminMediaRefreshStatsParams} from "@/lib/types/admin.types";
import type {
    AdminBookMergeSearch,
    AdminListsSearch,
    AdminMergeBooks,
    AdminMissingCoversSearch,
    AdminUpdateMediaCover,
    AdminUpdatePayload,
} from "@/lib/schemas/admin.schema";


export class AdminService {
    constructor(
        private accountService: AccountService,
        private statsService: StatsService,
        private mediaStatsRegistry: MediaStatsRegistry,
    ) {
    }

    async getUserOverviewForAdmin() {
        const mcpConnectedUsers = getMcpConnectedUsers();
        const userStats = await AdminUsersRepository.getUserStats();
        const recentUsers = await AdminUsersRepository.getActiveUsers(20);
        const usersPerPrivacy = await AdminUsersRepository.getUsersPerPrivacyValue();
        const cumulativeUsersPerMonth = await AdminUsersRepository.getCumUsersPerMonth();

        return {
            ...userStats,
            recentUsers,
            usersPerPrivacy,
            cumulativeUsersPerMonth,
            mcpConnectedUsers: {
                items: mcpConnectedUsers,
                count: mcpConnectedUsers.length,
            },
        };
    }

    async getPaginatedUsersForAdmin(data: SearchType) {
        return AdminUsersRepository.getPaginatedUsers(data);
    }

    async updateUserForAdmin(userId: number | undefined, payload: AdminUpdatePayload) {
        const { deleteUser, ...updatePayload } = payload;

        if (!userId && (updatePayload.showUpdateModal !== undefined || updatePayload.showOnboarding !== undefined)) {
            return AdminUsersRepository.updateGlobalFlag(updatePayload);
        }

        if (!userId) return;

        if (deleteUser) {
            return this.accountService.deleteUserAccount({ userId, type: "manual" });
        }

        const allowedKeys = new Set<keyof typeof updatePayload>(["emailVerified", "role", "privacy", "showOnboarding", "showUpdateModal"]);
        const isValidPayload = Object.keys(updatePayload).every((k) => allowedKeys.has(k as keyof typeof updatePayload));

        if (!isValidPayload) {
            throw new FormattedError("Invalid payload");
        }

        await AdminUsersRepository.updateUser(userId, updatePayload);
    }

    async getMissingCovers(search: AdminMissingCoversSearch) {
        return AdminCoversRepository.getMissingCovers(search);
    }

    async getBooksForMerge(search: AdminBookMergeSearch) {
        return AdminBookMergeRepository.getBooksForAdminMerge(search);
    }

    dismissBookMergeSuggestion(suggestionId: number) {
        const dismissed = AdminBookMergeRepository.dismissBookMergeSuggestion(suggestionId);
        if (!dismissed) {
            throw new FormattedError("This suggestion is no longer pending. Refresh the list to continue.");
        }
    }

    getBookMergePreview({ targetBookId, sourceBookIds }: AdminMergeBooks) {
        const existing = AdminBookMergeRepository.findBooksByIds([targetBookId, ...sourceBookIds]);
        const existingIds = new Set(existing.map(book => book.id));

        if (!existingIds.has(targetBookId)) {
            throw new FormattedError("Target book no longer exists.");
        }

        if (sourceBookIds.some(id => !existingIds.has(id))) {
            throw new FormattedError("One or more selected source books no longer exist.");
        }

        return AdminBookMergeRepository.getBookMergePreview(targetBookId, sourceBookIds);
    }

    mergeBooks({ targetBookId, sourceBookIds }: AdminMergeBooks): AdminBookMergeResult {
        return withTransaction(() => {
            const existing = AdminBookMergeRepository.findBooksByIds([targetBookId, ...sourceBookIds]);
            const existingIds = new Set(existing.map(book => book.id));

            if (!existingIds.has(targetBookId)) {
                throw new FormattedError("Target book no longer exists.");
            }

            if (sourceBookIds.some(id => !existingIds.has(id))) {
                throw new FormattedError("One or more selected source books no longer exist. Refresh the list and try again.");
            }

            const { recomputeStatsUserIds, ...result } = AdminBookMergeRepository.mergeBooks(targetBookId, sourceBookIds);

            if (recomputeStatsUserIds.length > 0) {
                const userStats = this.mediaStatsRegistry.get(MediaType.BOOKS).computeAllUsersStats(recomputeStatsUserIds);
                this.statsService.updateAllUsersPreComputedStats(MediaType.BOOKS, userStats);
            }

            return result;
        });
    }

    async updateMissingCover({ mediaType, mediaId, imageUrl, imageFile }: AdminUpdateMediaCover) {
        const { coverDirectory: dirSaveName } = getServerMediaDefinition(mediaType).identity;

        if (!AdminCoversRepository.hasMissingCover(mediaType, mediaId)) {
            throw new FormattedError("This media no longer needs a cover. Refresh the queue to continue.");
        }

        const imageCover = imageFile
            ? await saveUploadedImage({ file: imageFile, dirSaveName })
            : await saveImageFromUrl({ imageUrl, dirSaveName });

        if (imageCover === "default.jpg") {
            throw new FormattedError("Could not save this cover. Please choose another image.");
        }

        if (!AdminCoversRepository.updateMissingCover(mediaType, mediaId, imageCover)) {
            throw new FormattedError("A cover has already been added to this media. Refresh the queue to continue.");
        }
    }

    async getMediaOverviewForAdmin() {
        const mediaStats = await Promise.all(Object.values(MediaType).map(async (mediaType) => {
            const { added, updated } = await AdminAnalyticsRepository.getUserMediaAddedAndUpdatedForAdmin(mediaType);
            return { mediaType, added, updated };
        }));

        const addedThisMonth = mediaStats.reduce((sum, { added }) => sum + added.thisMonth, 0);
        const addedLastMonth = mediaStats.reduce((sum, { added }) => sum + added.lastMonth, 0);
        const updatedThisMonth = mediaStats.reduce((sum, { updated }) => sum + updated.thisMonth, 0);

        return {
            addedThisMonth,
            addedLastMonth,
            updatedThisMonth,
            addedComparedToLastMonth: addedThisMonth - addedLastMonth,
            addedPerMediaType: mediaStats.map(({ mediaType, added }) => ({ mediaType, ...added })),
            updatedPerMediaType: mediaStats.map(({ mediaType, updated }) => ({ mediaType, ...updated })),
        };
    }

    async getListsOverviewForAdmin() {
        const [overview, dynamicLists, createdPerMonth] = await Promise.all([
            AdminAnalyticsRepository.getCollectionsOverview(),
            AdminAnalyticsRepository.getDynamicListsOverview(),
            AdminAnalyticsRepository.getListsCreatedPerMonth(),
        ]);

        return {
            createdPerMonth,
            totalViews: overview.totalViews,
            totalLikes: overview.totalLikes,
            totalCollections: overview.total,
            totalCopies: overview.totalCopies,
            uniqueOwners: overview.uniqueOwners,
            collectionsPerPrivacy: overview.collectionsPerPrivacy,
            collectionsPerMediaType: overview.collectionsPerMediaType,
            createdThisMonth: {
                count: overview.createdThisMonth,
                comparedToLastMonth: overview.createdThisMonth - overview.createdPreviousMonth,
            },
            dynamicLists: {
                ...dynamicLists,
                comparedToLastMonth: dynamicLists.createdThisMonth - dynamicLists.createdPreviousMonth,
            },
        };
    }

    async getPaginatedListsForAdmin(data: AdminListsSearch) {
        return data.listType === "dynamic"
            ? AdminAnalyticsRepository.getPaginatedDynamicListsForAdmin(data)
            : AdminAnalyticsRepository.getPaginatedCollectionsForAdmin(data);
    }

    async getMediaRefreshStats({ dailyRange = "30d", topRange = "all", recentPage = 1 }: AdminMediaRefreshStatsParams = {}) {
        const mediaRefreshRangeDays = { "30d": 30, "90d": 90, "1y": 365, all: null };

        const mediaTypes = Object.values(MediaType);
        const topDays = mediaRefreshRangeDays[topRange];
        const dailyDays = mediaRefreshRangeDays[dailyRange];
        const today = new Date(new Date().setUTCHours(0, 0, 0, 0));

        const [dailyByType, topUsers, totalsByRole, totalsByType, summary, recentRefreshes] = await Promise.all([
            AdminMonitoringRepository.getMediaRefreshDailyCountsByType(dailyDays),
            AdminMonitoringRepository.getMediaRefreshTopUsers(topDays),
            AdminMonitoringRepository.getMediaRefreshTotalsByRole(),
            AdminMonitoringRepository.getMediaRefreshTotalsByType(),
            AdminMonitoringRepository.getMediaRefreshSummary(),
            AdminMonitoringRepository.getRecentMediaRefreshes(recentPage),
        ]);

        const countsByKey = new Map(dailyByType.map((row) => [`${row.date}|${row.mediaType}`, Number(row.count)]));

        const dailyStartDate = (dailyRange === "all")
            ? (summary.firstRefreshDate ? new Date(`${summary.firstRefreshDate}T00:00:00.000Z`) : null)
            : new Date(today.getTime() - ((dailyDays ?? 1) - 1) * 24 * 60 * 60 * 1000);

        const dailySeries = dailyStartDate
            ? this._buildDailySeriesByKey(
                dailyStartDate,
                today,
                mediaTypes,
                countsByKey,
                (date, mediaType, count) => ({ date, mediaType, count }),
            )
            : { data: [], dayCount: 0 };

        const normalizedTotalsByType = mediaTypes
            .map((mediaType) => ({
                mediaType,
                count: Number(totalsByType.find((row) => row.mediaType === mediaType)?.count ?? 0),
            }))
            .filter((row) => row.count > 0).sort((a, b) => b.count - a.count);

        const activeDays = summary.firstRefreshDate
            ? Math.max(1, Math.floor((today.getTime() - new Date(`${summary.firstRefreshDate}T00:00:00.000Z`).getTime()) / (24 * 60 * 60 * 1000)) + 1)
            : 0;

        return {
            topRange,
            topUsers,
            dailyRange,
            totalsByRole,
            recentRefreshes,
            daily: dailySeries.data,
            totalsByType: normalizedTotalsByType,
            dailyWindowDays: dailySeries.dayCount,
            summary: {
                total: summary.total,
                busiestDay: summary.busiestDay,
                uniqueUsers: summary.uniqueUsers,
                busiestCount: summary.busiestCount,
                avgPerDay: summary.total && activeDays ? Math.round((summary.total / activeDays) * 10) / 10 : 0,
            },
        };
    }

    async getApiMonitoringStats({ range = "30d", dailyRange = "30d", recentPage = 1 }: AdminApiMonitoringParams = {}) {
        await flushProviderApiRedisRollups().catch((err) => {
            logger.warn({ err }, "Failed to flush provider API Redis rollups before reading stats");
        });

        const rangeDays = { "24h": 1, "7d": 7, "30d": 30, "90d": 90, all: null };

        const selectedDays = rangeDays[range];
        const dailyDays = rangeDays[dailyRange];
        const today = new Date(new Date().setUTCHours(0, 0, 0, 0));

        const [providers, dailyByProvider, totalsByProvider, statusTotals, summary, recentCalls, liveRedis] = await Promise.all([
            AdminMonitoringRepository.getApiCallProviders(),
            AdminMonitoringRepository.getApiCallDailyCountsByProvider(dailyDays),
            AdminMonitoringRepository.getApiCallTotalsByProvider(selectedDays),
            AdminMonitoringRepository.getApiCallStatusTotals(),
            AdminMonitoringRepository.getApiCallSummary(),
            AdminMonitoringRepository.getRecentApiCalls(recentPage),
            getProviderApiRedisSnapshot().catch((err) => {
                logger.warn({ err }, "Failed to read provider API live Redis snapshot");
                return null;
            }),
        ]);

        const firstCallDate = summary.firstCallAt ? new Date(summary.firstCallAt) : null;
        const providerKeys = providers.length > 0 ? providers : totalsByProvider.map((row) => row.provider);
        const countsByKey = new Map(dailyByProvider.map((row) => [`${row.date}|${row.provider}`, Number(row.count)]));

        const dailyStartDate = (dailyRange === "all")
            ? (firstCallDate ? new Date(firstCallDate.setUTCHours(0, 0, 0, 0)) : null)
            : new Date(today.getTime() - ((dailyDays ?? 1) - 1) * 24 * 60 * 60 * 1000);

        const dailySeries = dailyStartDate
            ? this._buildDailySeriesByKey(
                dailyStartDate,
                today,
                providerKeys,
                countsByKey,
                (date, provider, count) => ({ date, provider, count }),
            )
            : { data: [], dayCount: 0 };

        const firstCallAtMs = summary.firstCallAt ? new Date(summary.firstCallAt).getTime() : null;
        const firstCallDayMs = summary.firstCallAt ? new Date(summary.firstCallAt).setUTCHours(0, 0, 0, 0) : null;

        const activeSeconds = firstCallAtMs !== null ? Math.max(1, Math.floor((Date.now() - firstCallAtMs) / 1000)) : 0;
        const activeDays = firstCallDayMs !== null
            ? Math.max(1, Math.floor((today.getTime() - firstCallDayMs) / (24 * 60 * 60 * 1000)) + 1)
            : 0;

        return {
            range,
            liveRedis,
            dailyRange,
            recentCalls,
            statusTotals,
            totalsByProvider,
            daily: dailySeries.data,
            providers: providerKeys,
            dailyWindowDays: dailySeries.dayCount,
            summary: {
                ...summary,
                avgPerSecond: summary.total && activeSeconds ? summary.total / activeSeconds : 0,
                avgPerDay: summary.total && activeDays ? Math.round((summary.total / activeDays) * 10) / 10 : 0,
            },
        };
    }

    private _buildDailySeriesByKey = <TKey extends string, TDatum>(
        startDate: Date,
        endDate: Date,
        keys: readonly TKey[],
        countsMap: Map<string, number>,
        createDatum: (date: string, key: TKey, count: number) => TDatum,
    ) => {
        const dayCount = Math.max(1, Math.floor((endDate.getTime() - startDate.getTime()) / (24 * 60 * 60 * 1000)) + 1);

        const data = Array.from({ length: dayCount }, (_value, idx) => {
            const date = new Date(startDate);
            date.setUTCDate(startDate.getUTCDate() + idx);
            const dateKey = date.toISOString().slice(0, 10);

            return keys.map((key) => createDatum(dateKey, key, countsMap.get(`${dateKey}|${key}`) ?? 0));
        }).flat();

        return { data, dayCount };
    };
}
