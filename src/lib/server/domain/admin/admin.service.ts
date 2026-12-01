import {MediaType} from "@/lib/utils/enums";
import type {SearchType} from "@/lib/schemas";
import {logger} from "@/lib/server/core/logger";
import {FormattedError} from "@/lib/utils/error-classes";
import {withTransaction} from "@/lib/server/database/async-storage";
import {StatsService} from "@/lib/server/domain/stats/stats.service";
import {AccountService} from "@/lib/server/domain/account/account.service";
import {getMcpConnectedUsers} from "@/lib/server/domain/mcp/mcp.repository";
import {MediaStatsRegistry} from "@/lib/server/domain/media/media.registries";
import {flushProviderApiRedisRollups} from "@/lib/server/core/api-monitoring";
import {AdminUsersRepository} from "@/lib/server/domain/admin/admin-users.repository";
import {saveImageFromUrl, saveUploadedImage} from "@/lib/server/core/images/image-saver";
import {AdminCoversRepository} from "@/lib/server/domain/admin/admin-covers.repository";
import {getServerMediaDefinition} from "@/lib/media-definitions/definition.registry.server";
import {AdminAnalyticsRepository} from "@/lib/server/domain/admin/admin-analytics.repository";
import {AdminMonitoringRepository} from "@/lib/server/domain/admin/admin-monitoring.repository";
import {AdminBookCurationRepository} from "@/lib/server/domain/admin/admin-book-curation.repository";
import {reconcileBookCurationOnCoverUpdated} from "@/lib/server/domain/maintenance/book-curation-reconciliation";
import {AdminApiMonitoringParams, AdminAuthorMergeResult, AdminBookMergeResult, AdminMediaRefreshStatsParams} from "@/lib/types/admin.types";
import type {
    AdminBookCurationSearch,
    AdminListsSearch,
    AdminMergeAuthors,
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

    async getUserOverview() {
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

    async getPaginatedUsers(data: SearchType) {
        return AdminUsersRepository.getPaginatedUsers(data);
    }

    async updateUser(userId: number | undefined, payload: AdminUpdatePayload) {
        const { deleteUser, ...updatePayload } = payload;

        if (!userId && (updatePayload.showUpdateModal !== undefined || updatePayload.showOnboarding !== undefined)) {
            return AdminUsersRepository.updateGlobalFlag(updatePayload);
        }

        if (!userId) return;

        if (deleteUser) {
            return this.accountService.deleteUserAccount({ userId, type: "manual" });
        }

        if (Object.keys(updatePayload).length === 0) return;

        await AdminUsersRepository.updateUser(userId, updatePayload);
    }

    async getMissingCovers(search: AdminMissingCoversSearch) {
        return AdminCoversRepository.getMissingCovers(search);
    }

    async getBookCurationInbox(search: AdminBookCurationSearch) {
        return AdminBookCurationRepository.getBookCurationInbox(search);
    }

    dismissBookCurationSuggestion(suggestionId: number) {
        const dismissed = AdminBookCurationRepository.dismissSuggestion(suggestionId);
        if (!dismissed) {
            throw new FormattedError("This suggestion is no longer pending. Refresh the list to continue.");
        }
    }

    async approveBookCoverSuggestion(suggestionId: number) {
        const suggestion = AdminBookCurationRepository.getPendingCoverSuggestion(suggestionId);
        if (!suggestion) {
            throw new FormattedError("This cover suggestion is no longer pending. Refresh the list to continue.");
        }

        if (!AdminCoversRepository.hasMissingCover(MediaType.BOOKS, suggestion.bookId)) {
            reconcileBookCurationOnCoverUpdated(suggestion.bookId);
            throw new FormattedError("This book already has a cover. Refresh the list to continue.");
        }

        const { coverDirectory: dirSaveName } = getServerMediaDefinition(MediaType.BOOKS).identity;
        const imageCover = await saveImageFromUrl({ imageUrl: suggestion.imageUrl, dirSaveName });

        if (imageCover === "default.jpg") {
            throw new FormattedError("Could not download this cover image. Dismiss the suggestion or set a cover manually.");
        }

        withTransaction(() => {
            if (!AdminCoversRepository.updateMissingCover(MediaType.BOOKS, suggestion.bookId, imageCover)) {
                throw new FormattedError("A cover has already been added to this book. Refresh the list to continue.");
            }
            reconcileBookCurationOnCoverUpdated(suggestion.bookId);
        });
    }

    getBookMergePreview({ targetBookId, sourceBookIds }: AdminMergeBooks) {
        const existing = AdminBookCurationRepository.findBooksByIds([targetBookId, ...sourceBookIds]);
        const existingIds = new Set(existing.map(book => book.id));

        if (!existingIds.has(targetBookId)) {
            throw new FormattedError("Target book no longer exists.");
        }

        if (sourceBookIds.some(id => !existingIds.has(id))) {
            throw new FormattedError("One or more selected source books no longer exist.");
        }

        return AdminBookCurationRepository.getBookMergePreview(targetBookId, sourceBookIds);
    }

    mergeBooks({ targetBookId, sourceBookIds }: AdminMergeBooks): AdminBookMergeResult {
        return withTransaction(() => {
            const existing = AdminBookCurationRepository.findBooksByIds([targetBookId, ...sourceBookIds]);
            const existingIds = new Set(existing.map(book => book.id));

            if (!existingIds.has(targetBookId)) {
                throw new FormattedError("Target book no longer exists.");
            }

            if (sourceBookIds.some(id => !existingIds.has(id))) {
                throw new FormattedError("One or more selected source books no longer exist. Refresh the list and try again.");
            }

            const { recomputeStatsUserIds, ...result } = AdminBookCurationRepository.mergeBooks(targetBookId, sourceBookIds);

            if (recomputeStatsUserIds.length > 0) {
                const userStats = this.mediaStatsRegistry.get(MediaType.BOOKS).computeAllUsersStats(recomputeStatsUserIds);
                this.statsService.updateAllUsersPreComputedStats(MediaType.BOOKS, userStats);
            }

            return result;
        });
    }

    mergeAuthors({ targetName, sourceNames }: AdminMergeAuthors): AdminAuthorMergeResult {
        const result = AdminBookCurationRepository.mergeAuthors(targetName, sourceNames);
        if (result.updatedBooksCount === 0) {
            throw new FormattedError("Selected author variants no longer exist. Refresh the list to continue.");
        }
        return result;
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

        withTransaction(() => {
            if (!AdminCoversRepository.updateMissingCover(mediaType, mediaId, imageCover)) {
                throw new FormattedError("A cover has already been added to this media. Refresh the queue to continue.");
            }
            if (mediaType === MediaType.BOOKS) {
                reconcileBookCurationOnCoverUpdated(mediaId);
            }
        });
    }

    async getMediaOverview() {
        const mediaStats = await Promise.all(Object.values(MediaType).map(async (mediaType) => {
            const { added, updated } = await AdminAnalyticsRepository.getUserMediaAddedAndUpdated(mediaType);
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

    async getListsOverview() {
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

    async getPaginatedLists(data: AdminListsSearch) {
        return data.listType === "dynamic"
            ? AdminAnalyticsRepository.getPaginatedDynamicLists(data)
            : AdminAnalyticsRepository.getPaginatedCollections(data);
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

    async getApiMonitoringStats({ range = "30d", dailyRange = "30d" }: AdminApiMonitoringParams = {}) {
        await flushProviderApiRedisRollups().catch((err) => {
            logger.warn({ err }, "Failed to flush provider API Redis rollups before reading stats");
        });

        const rangeDays = { "24h": 1, "7d": 7, "30d": 30, "90d": 90, all: null };

        const selectedDays = rangeDays[range];
        const dailyDays = rangeDays[dailyRange];
        const today = new Date(new Date().setUTCHours(0, 0, 0, 0));

        const [providers, dailyByProvider, totalsByProvider, summary] = await Promise.all([
            AdminMonitoringRepository.getApiCallProviders(),
            AdminMonitoringRepository.getApiCallDailyCountsByProvider(dailyDays),
            AdminMonitoringRepository.getApiCallTotalsByProvider(selectedDays),
            AdminMonitoringRepository.getApiCallSummary(),
        ]);

        const firstCallDayMs = summary.firstCallAt ? new Date(summary.firstCallAt).setUTCHours(0, 0, 0, 0) : null;
        const providerKeys = providers.length > 0 ? providers : totalsByProvider.map((row) => row.provider);
        const countsByKey = new Map(dailyByProvider.map((row) => [`${row.date}|${row.provider}`, Number(row.count)]));

        const dailyStartDate = (dailyRange === "all")
            ? (firstCallDayMs !== null ? new Date(firstCallDayMs) : null)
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

        const activeDays = firstCallDayMs !== null
            ? Math.max(1, Math.floor((today.getTime() - firstCallDayMs) / (24 * 60 * 60 * 1000)) + 1)
            : 0;

        return {
            range,
            dailyRange,
            totalsByProvider,
            daily: dailySeries.data,
            providers: providerKeys,
            summary: {
                ...summary,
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
