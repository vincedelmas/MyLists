import {logger} from "@/server/core/logger";
import {MediaType, RoleType} from "@/shared/utils/enums";
import {createBookSchema} from "@/shared/schemas/books.schema";
import {dateFromUTCInput} from "@/shared/utils/formatting/date";
import {hasRequiredRole, toActor} from "@/server/authorization";
import {getCacheManager} from "@/server/core/cache/cache-manager";
import * as accountReads from "@/server/domain/account/account.reads";
import {getMediaModule, type MediaModuleByType} from "@/server/domain/media/media.registries";
import {getActiveMediaTypes} from "@/shared/utils/media/list-activation";
import {getMediaDefinition, TREND_MEDIA_TYPES, type TrendMediaType} from "@/shared/media-definitions/definition.registry";
import {ONE_DAY_CACHE_TTL_MS, TRENDS_CACHE_KEY} from "@/server/core/cache/cache-keys";
import * as achievementService from "@/server/domain/achievements/achievements.service";
import * as mediaTrackingService from "@/server/domain/tracking/media-tracking.service";
import {mediaTypeApiIdSchema, mediaTypeMediaIdSchema} from "@/shared/schemas/common.schema";
import * as adminMonitoringMutations from "@/server/domain/admin/admin-monitoring.mutations";
import {RELEASE_CALENDAR_MEDIA_TYPES, releaseCalendarRangeSchema} from "@/shared/schemas/release-calendar.schema";
import {editMediaDetailsSchema, mediaCategoryDetailsSchema, mediaCommunityActivitySchema} from "@/shared/schemas/media-details.schema";
import {
    authedProcedure,
    managerProcedure,
    mediaPublicProcedure,
    mediaReadProcedure,
    mediaWriteProcedure,
    publicAuthProcedure,
    publicProcedure,
} from "@/server/rpc/procedures";


type MediaDetailsOutput = {
    [T in MediaType]: Omit<ReturnType<MediaModuleByType[T]["reads"]["getMediaAndUserDetails"]>, "mediaType"> & {
        mediaType: T;
    };
}[MediaType];


type TrendsItem = Awaited<ReturnType<ReturnType<MediaModuleByType[TrendMediaType]["getExternalProvider"]>["getTrends"]>>[number];


export const mediaRouter = {
    getDetails: mediaPublicProcedure
        .input(mediaTypeMediaIdSchema)
        .handler(({ input: { mediaType, mediaId }, context: { currentUser } }) => {
            return getMediaModule(mediaType).reads.getMediaAndUserDetails(currentUser?.id, mediaId) as MediaDetailsOutput;
        }),

    getCommunityActivity: publicAuthProcedure
        .input(mediaCommunityActivitySchema)
        .handler(({ input: { mediaType, mediaId, search }, context: { currentUser } }) => {
            return getMediaModule(mediaType).reads.getMediaCommunityActivity(toActor(currentUser), mediaId, search);
        }),

    resolveExternal: mediaWriteProcedure
        .input(mediaTypeApiIdSchema)
        .handler(async ({ input: { mediaType, apiId } }) => {
            const mediaId = await getMediaModule(mediaType).getIngestionService().storeFromExternal(apiId);
            return { mediaId };
        }),

    getCategoryDetails: publicAuthProcedure
        .input(mediaCategoryDetailsSchema)
        .handler(({ input: { mediaType, category, name, filters }, context: { currentUser } }) => {
            return getMediaModule(mediaType).reads.getMediaCategoryDetails(category, name, filters, currentUser?.id);
        }),

    refreshDetails: authedProcedure
        .input(mediaTypeMediaIdSchema)
        .handler(async ({ input: { mediaType, mediaId }, context: { currentUser }, errors }) => {
            const mediaModule = getMediaModule(mediaType);
            const ingestionService = mediaModule.getIngestionService();
            const isManagerOrAbove = hasRequiredRole(toActor(currentUser), RoleType.MANAGER);

            if (!isManagerOrAbove && getMediaDefinition(mediaType).refresh?.managerOnly) {
                throw errors.BAD_REQUEST({ message: `Unauthorized to refresh ${getMediaDefinition(mediaType).terminology.entry.singular} metadata.` });
            }

            const media = mediaModule.reads.findById(mediaId);
            if (!media) {
                throw errors.BAD_REQUEST({ message: "Media not found, cannot refresh metadata." });
            }

            const refreshBlockReason = mediaModule.definition.policy.canRefresh?.(media as never);
            if (refreshBlockReason) {
                throw errors.BAD_REQUEST({ message: refreshBlockReason });
            }

            if (!isManagerOrAbove && media.lastApiUpdate) {
                const lastUpdateTime = dateFromUTCInput(media.lastApiUpdate).getTime();
                const nextAvailableRefresh = lastUpdateTime + (24 * 60 * 60 * 1000);

                if (Date.now() < nextAvailableRefresh) {
                    throw errors.BAD_REQUEST({ message: "You can refresh metadata once every 24 hours." });
                }
            }

            const refreshed = await ingestionService.refreshFromExternal(media.apiId);
            if (!refreshed) throw errors.BAD_REQUEST({ message: "Media not found, cannot refresh metadata." });

            try {
                adminMonitoringMutations.logMediaRefresh(currentUser.id, mediaType, media.apiId);
            }
            catch (err) {
                logger.warn({ err, userId: currentUser.id, mediaType, apiId: media.apiId }, "Failed to log media refresh");
            }
        }),

    checkGameHltb: publicProcedure
        .input(mediaTypeMediaIdSchema)
        .handler(({ input: { mediaType, mediaId }, errors }) => {
            if (mediaType !== MediaType.GAMES) {
                throw errors.BAD_REQUEST({ message: "HLTB lookup is only available for games." });
            }

            return getMediaModule(MediaType.GAMES).getIngestionService().checkMissingHltb(mediaId);
        }),

    getGamePlatforms: mediaReadProcedure
        .input(mediaTypeMediaIdSchema)
        .handler(({ input: { mediaType, mediaId }, errors }) => {
            if (mediaType !== MediaType.GAMES) {
                throw errors.BAD_REQUEST({ message: "Platform lookup is only available for games ;)." });
            }

            return getMediaModule(MediaType.GAMES).reads.getCompatiblePlatforms(mediaId);
        }),

    getEditableDetails: managerProcedure
        .input(mediaTypeMediaIdSchema)
        .handler(({ input: { mediaType, mediaId } }) => {
            return getMediaModule(mediaType).reads.getMediaEditableFields(mediaId);
        }),

    updateEditableDetails: managerProcedure
        .input(editMediaDetailsSchema)
        .handler(({ input: { mediaType, mediaId, payload } }) => {
            return getMediaModule(mediaType).mutations.updateMediaEditableFields(mediaId, payload);
        }),

    createBook: mediaWriteProcedure
        .input(createBookSchema)
        .handler(async ({ input, context: { currentUser } }) => {
            const { mediaId, status } = await mediaTrackingService.createManualBook(currentUser.id, input);

            const unlockedAchievements = await achievementService.evaluateEvent(currentUser.id, {
                status,
                mediaId,
                type: "media-added",
                mediaType: MediaType.BOOKS,
            });

            return { mediaId, unlockedAchievements };
        }),

    getTrends: publicProcedure.handler(() => {
        return getCacheManager().wrap(
            TRENDS_CACHE_KEY,
            async () => {
                const entries = await Promise.all(
                    TREND_MEDIA_TYPES.map(async (mediaType) => [
                        mediaType,
                        await getMediaModule(mediaType).getExternalProvider().getTrends(),
                    ] as const),
                );

                return Object.fromEntries(entries) as Record<TrendMediaType, TrendsItem[]>;
            },
            { ttl: ONE_DAY_CACHE_TTL_MS },
        );
    }),

    getReleaseCalendar: authedProcedure
        .input(releaseCalendarRangeSchema)
        .handler(({ input, context: { currentUser } }) => {
            const settings = accountReads.getMinimalUserSettings(currentUser.id);
            const activeMediaTypes = new Set(getActiveMediaTypes(settings));

            const mediaTypes = RELEASE_CALENDAR_MEDIA_TYPES.filter(type => activeMediaTypes.has(type));
            const releases = mediaTypes.map(mediaType =>
                getMediaModule(mediaType).reads.getReleaseCalendarMedia(currentUser.id, input),
            );

            return {
                mediaTypes,
                items: releases.flat(),
            };
        }),
};
