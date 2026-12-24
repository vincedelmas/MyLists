import {MediaType} from "@/shared/utils/enums";
import type {
    AdminBookCurationSearch,
    AdminListsSearch,
    AdminMergeAuthors,
    AdminMergeBooks,
    AdminStatsRange,
    AdminUpdatePayload,
    SearchType,
} from "@/shared/schemas/admin.schema";
import type {MediaCoverUpdate, SimpleSearch} from "@/shared/schemas/common.schema";
import {logger} from "@/server/core/logger";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {formatMonthYear} from "@/shared/utils/formatting/date";
import {withTransaction} from "@/server/database/async-storage";
import {ALL_MEDIA_TYPES} from "@/shared/media-definitions/definition.registry";
import {StatsService} from "@/server/domain/stats/stats.service";
import {AccountService} from "@/server/domain/account/account.service";
import {getMcpConnectedUsers} from "@/server/mcp/mcp.repository";
import {MediaStatsRegistry} from "@/server/domain/media/media.registries";
import {flushProviderApiRedisRollups} from "@/server/core/api-monitoring";
import {AdminUsersRepository} from "@/server/domain/admin/admin-users.repository";
import {saveImageFromUrl, saveUploadedImage} from "@/server/core/images/image-saver";
import {AdminCoversRepository} from "@/server/domain/admin/admin-covers.repository";
import {getServerMediaDefinition} from "@/server/media-definitions/definition.registry";
import {AdminAnalyticsRepository} from "@/server/domain/admin/admin-analytics.repository";
import {AdminMonitoringRepository} from "@/server/domain/admin/admin-monitoring.repository";
import {AdminBookCurationRepository} from "@/server/domain/admin/admin-book-curation.repository";


const ADMIN_STATS_RANGE_DAYS: Record<NonNullable<AdminStatsRange["range"]>, number | null> = {
    "24h": 1,
    "7d": 7,
    "30d": 30,
    "90d": 90,
    "1y": 365,
    all: null,
};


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

    async getMissingCovers(search: SimpleSearch) {
        return AdminCoversRepository.getMissingCovers(search);
    }

    async getBookCurationInbox(search: AdminBookCurationSearch) {
        return AdminBookCurationRepository.getBookCurationInbox(search);
    }

    dismissBookCurationSuggestion(suggestionId: number) {
        const dismissed = AdminBookCurationRepository.dismissSuggestion(suggestionId);
        if (!dismissed) {
            throw rpcErrors.BAD_REQUEST({ message: "This suggestion is no longer pending. Refresh the list to continue." });
        }
    }

    private _assertMergeBooksExist(targetBookId: number, sourceBookIds: number[], refreshHint = false) {
        const existing = AdminBookCurationRepository.findBooksByIds([targetBookId, ...sourceBookIds]);
        const existingIds = new Set(existing.map(book => book.id));

        if (!existingIds.has(targetBookId)) {
            throw rpcErrors.BAD_REQUEST({ message: "Target book no longer exists." });
        }

        if (sourceBookIds.some(id => !existingIds.has(id))) {
            const suffix = refreshHint ? " Refresh the list and try again." : "";
            throw rpcErrors.BAD_REQUEST({ message: `One or more selected source books no longer exist.${suffix}` });
        }
    }

    getBookMergePreview({ targetBookId, sourceBookIds }: AdminMergeBooks) {
        this._assertMergeBooksExist(targetBookId, sourceBookIds);
        return AdminBookCurationRepository.getBookMergePreview(targetBookId, sourceBookIds);
    }

    mergeBooks({ targetBookId, sourceBookIds }: AdminMergeBooks) {
        return withTransaction(() => {
            this._assertMergeBooksExist(targetBookId, sourceBookIds, true);

            const { recomputeStatsUserIds, ...result } = AdminBookCurationRepository.mergeBooks(targetBookId, sourceBookIds);

            if (recomputeStatsUserIds.length > 0) {
                const userStats = this.mediaStatsRegistry.get(MediaType.BOOKS).computeAllUsersStats(recomputeStatsUserIds);
                this.statsService.updateAllUsersPreComputedStats(MediaType.BOOKS, userStats);
            }

            return result;
        });
    }

    mergeAuthors({ targetName, sourceNames }: AdminMergeAuthors) {
        const result = AdminBookCurationRepository.mergeAuthors(targetName, sourceNames);
        if (result.updatedBooksCount === 0) {
            throw rpcErrors.BAD_REQUEST({ message: "Selected author variants no longer exist. Refresh the list to continue." });
        }
        return result;
    }

    async updateMissingCover({ mediaType, mediaId, imageUrl, imageFile }: MediaCoverUpdate) {
        const { coverDirectory: dirSaveName } = getServerMediaDefinition(mediaType).identity;

        if (!AdminCoversRepository.hasMissingCover(mediaType, mediaId)) {
            throw rpcErrors.BAD_REQUEST({ message: "This media no longer needs a cover. Refresh the queue to continue." });
        }

        const imageCover = imageFile
            ? await saveUploadedImage({ file: imageFile, dirSaveName })
            : await saveImageFromUrl({ imageUrl, dirSaveName });

        if (imageCover === "default.jpg") {
            throw rpcErrors.BAD_REQUEST({ message: "Could not save this cover. Please choose another image." });
        }

        if (!AdminCoversRepository.updateMissingCover(mediaType, mediaId, imageCover)) {
            throw rpcErrors.BAD_REQUEST({ message: "A cover has already been added to this media. Refresh the queue to continue." });
        }
    }

    async getMediaOverview() {
        const now = new Date();
        const months = Array.from({ length: 12 }, (_v, idx) => {
            const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11 + idx, 1));
            return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
        });

        const windowStart = `${months[0]}-01`;
        const currentMonth = months[11];
        const previousMonth = months[10];

        const addedRows = AdminAnalyticsRepository.getMonthlyMediaAdded(windowStart);
        const updateRows = AdminAnalyticsRepository.getMonthlyMediaUpdates(windowStart);
        const activeUserRows = AdminAnalyticsRepository.getMonthlyActiveMediaUsers(`${previousMonth}-01`);

        const addedMap = new Map(addedRows.map(r => [`${r.month}|${r.mediaType}`, r.count]));
        const updatesMap = new Map(updateRows.map(r => [`${r.month}|${r.mediaType}`, r.count]));
        const activeUsersMap = new Map(activeUserRows.map(r => [r.month, r.users]));

        const monthlyAdded = months.flatMap(month => {
            const label = formatMonthYear(month);
            return ALL_MEDIA_TYPES.map(mediaType => ({ month: label, mediaType, count: addedMap.get(`${month}|${mediaType}`) ?? 0 }));
        });
        const monthlyUpdates = months.flatMap(month => {
            const label = formatMonthYear(month);
            return ALL_MEDIA_TYPES.map(mediaType => ({ month: label, mediaType, count: updatesMap.get(`${month}|${mediaType}`) ?? 0 }));
        });

        const sumMonth = (rows: Array<{ month: string; count: number }>, month: string) => {
            return rows.reduce((sum, r) => (r.month === month ? sum + r.count : sum), 0);
        };

        const totalUpdates12m = updateRows.reduce((sum, r) => sum + r.count, 0);
        const activeMonths = Math.max(1, new Set(updateRows.map(r => r.month)).size);

        return {
            previousMonthLabel: formatMonthYear(previousMonth),
            summary: {
                addedThisMonth: sumMonth(addedRows, currentMonth),
                addedLastMonth: sumMonth(addedRows, previousMonth),
                updatesThisMonth: sumMonth(updateRows, currentMonth),
                updatesLastMonth: sumMonth(updateRows, previousMonth),
                activeMediaUsersThisMonth: activeUsersMap.get(currentMonth) ?? 0,
                activeMediaUsersLastMonth: activeUsersMap.get(previousMonth) ?? 0,
                avgMonthlyUpdates: Math.round(totalUpdates12m / activeMonths),
            },
            monthlyAdded,
            monthlyUpdates,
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

    async getMediaRefreshStats({ dailyRange = "30d", topRange = "all", recentPage = 1 }: AdminStatsRange = {}) {
        const mediaTypes = Object.values(MediaType);
        const topDays = ADMIN_STATS_RANGE_DAYS[topRange];
        const dailyDays = ADMIN_STATS_RANGE_DAYS[dailyRange];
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
        const firstRefreshDayMs = summary.firstRefreshDate ? new Date(`${summary.firstRefreshDate}T00:00:00.000Z`).getTime() : null;
        const dailySeries = this._buildDailySeriesWindow({
            today,
            dailyDays,
            dailyRange,
            keys: mediaTypes,
            countsMap: countsByKey,
            total: summary.total,
            firstDayMs: firstRefreshDayMs,
            createDatum: (date, mediaType, count) => ({ date, mediaType, count }),
        });

        const normalizedTotalsByType = mediaTypes
            .map((mediaType) => ({
                mediaType,
                count: Number(totalsByType.find((row) => row.mediaType === mediaType)?.count ?? 0),
            }))
            .filter((row) => row.count > 0).sort((a, b) => b.count - a.count);

        return {
            topRange,
            topUsers,
            dailyRange,
            totalsByRole,
            recentRefreshes,
            daily: dailySeries.data,
            totalsByType: normalizedTotalsByType,
            summary: {
                total: summary.total,
                busiestDay: summary.busiestDay,
                uniqueUsers: summary.uniqueUsers,
                busiestCount: summary.busiestCount,
                avgPerDay: dailySeries.avgPerDay,
            },
        };
    }

    async getApiMonitoringStats({ range = "30d", dailyRange = "30d" }: AdminStatsRange = {}) {
        await flushProviderApiRedisRollups().catch((err) => {
            logger.warn({ err }, "Failed to flush provider API Redis rollups before reading stats");
        });

        const selectedDays = ADMIN_STATS_RANGE_DAYS[range];
        const dailyDays = ADMIN_STATS_RANGE_DAYS[dailyRange];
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
        const dailySeries = this._buildDailySeriesWindow({
            today,
            dailyDays,
            dailyRange,
            keys: providerKeys,
            countsMap: countsByKey,
            total: summary.total,
            firstDayMs: firstCallDayMs,
            createDatum: (date, provider, count) => ({ date, provider, count }),
        });

        return {
            range,
            dailyRange,
            totalsByProvider,
            daily: dailySeries.data,
            providers: providerKeys,
            summary: {
                ...summary,
                avgPerDay: dailySeries.avgPerDay,
            },
        };
    }

    private _buildDailySeriesWindow = <TKey extends string, TDatum>({
        today,
        dailyRange,
        dailyDays,
        firstDayMs,
        total,
        keys,
        countsMap,
        createDatum,
    }: {
        today: Date;
        total: number;
        dailyRange: string;
        dailyDays: number | null;
        firstDayMs: number | null;
        keys: readonly TKey[];
        countsMap: Map<string, number>;
        createDatum: (date: string, key: TKey, count: number) => TDatum;
    }) => {
        const dayMs = 24 * 60 * 60 * 1000;
        const activeDays = firstDayMs !== null ? Math.max(1, Math.floor((today.getTime() - firstDayMs) / dayMs) + 1) : 0;
        const avgPerDay = total && activeDays ? Math.round((total / activeDays) * 10) / 10 : 0;
        const startDate = dailyRange === "all"
            ? (firstDayMs !== null ? new Date(firstDayMs) : null)
            : new Date(today.getTime() - ((dailyDays ?? 1) - 1) * dayMs);

        if (!startDate) return { data: [] as TDatum[], dayCount: 0, avgPerDay };

        const dayCount = Math.max(1, Math.floor((today.getTime() - startDate.getTime()) / dayMs) + 1);
        const data = Array.from({ length: dayCount }, (_value, idx) => {
            const date = new Date(startDate);
            date.setUTCDate(startDate.getUTCDate() + idx);
            const dateKey = date.toISOString().slice(0, 10);

            return keys.map((key) => createDatum(dateKey, key, countsMap.get(`${dateKey}|${key}`) ?? 0));
        }).flat();

        return { data, dayCount, avgPerDay };
    };
}
