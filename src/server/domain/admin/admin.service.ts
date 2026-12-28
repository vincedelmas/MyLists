import {logger} from "@/server/core/logger";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import type {MediaCoverUpdate} from "@/shared/schemas/common.schema";
import type {AdminStatsRange} from "@/shared/schemas/admin.schema";
import {flushProviderApiRedisRollups} from "@/server/core/api-monitoring";
import {saveImageFromUrl, saveUploadedImage} from "@/server/core/images/image-saver";
import {getServerMediaDefinition} from "@/server/media-definitions/definition.registry";
import * as adminCoversReads from "@/server/domain/admin/admin-covers.reads";
import * as adminCoversMutations from "@/server/domain/admin/admin-covers.mutations";
import * as adminMonitoringReads from "@/server/domain/admin/admin-monitoring.reads";


export const updateMissingCover = async ({ mediaType, mediaId, imageUrl, imageFile }: MediaCoverUpdate) => {
    const { coverDirectory: dirSaveName } = getServerMediaDefinition(mediaType).identity;

    if (!adminCoversReads.hasMissingCover(mediaType, mediaId)) {
        throw rpcErrors.BAD_REQUEST({ message: "This media no longer needs a cover. Refresh the queue to continue." });
    }

    const imageCover = imageFile
        ? await saveUploadedImage({ file: imageFile, dirSaveName })
        : await saveImageFromUrl({ imageUrl, dirSaveName });

    if (imageCover === "default.jpg") {
        throw rpcErrors.BAD_REQUEST({ message: "Could not save this cover. Please choose another image." });
    }

    if (!adminCoversMutations.updateMissingCover(mediaType, mediaId, imageCover)) {
        throw rpcErrors.BAD_REQUEST({ message: "A cover has already been added to this media. Refresh the queue to continue." });
    }
};


export const getApiMonitoringStats = async ({ range = "30d", dailyRange = "30d" }: AdminStatsRange = {}) => {
    await flushProviderApiRedisRollups().catch((err) => {
        logger.warn({ err }, "Failed to flush provider API Redis rollups before reading stats");
    });

    const selectedDays = adminMonitoringReads.ADMIN_STATS_RANGE_DAYS[range];
    const dailyDays = adminMonitoringReads.ADMIN_STATS_RANGE_DAYS[dailyRange];
    const today = new Date(new Date().setUTCHours(0, 0, 0, 0));

    const providers = adminMonitoringReads.getApiCallProviders();
    const dailyByProvider = adminMonitoringReads.getApiCallDailyCountsByProvider(dailyDays);
    const totalsByProvider = adminMonitoringReads.getApiCallTotalsByProvider(selectedDays);
    const summary = adminMonitoringReads.getApiCallSummary();

    const firstCallDayMs = summary.firstCallAt ? new Date(summary.firstCallAt).setUTCHours(0, 0, 0, 0) : null;
    const providerKeys = providers.length > 0 ? providers : totalsByProvider.map((row) => row.provider);
    const countsByKey = new Map(dailyByProvider.map((row) => [`${row.date}|${row.provider}`, Number(row.count)]));
    const dailySeries = adminMonitoringReads.buildDailySeriesWindow({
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
};
