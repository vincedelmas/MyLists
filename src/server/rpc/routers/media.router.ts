import {logger} from "@/server/core/logger";
import {MediaType, RoleType} from "@/shared/utils/enums";
import {createBookSchema} from "@/shared/schemas/books.schema";
import {dateFromUTCInput} from "@/shared/utils/formatting/date";
import {hasRequiredRole, toActor} from "@/server/authorization";
import {getCacheManager} from "@/server/core/cache/cache-manager";
import * as accountReads from "@/server/domain/account/account.reads";
import {getMediaModule} from "@/server/domain/media/media.registries";
import {getActiveMediaTypes} from "@/shared/utils/media/list-activation";
import {isManualBookId} from "@/server/media-definitions/books.definition";
import * as achievementService from "@/server/domain/achievements/achievements.service";
import * as mediaTrackingService from "@/server/domain/tracking/media-tracking.service";
import * as adminMonitoringMutations from "@/server/domain/admin/admin-monitoring.mutations";
import {ONE_DAY_CACHE_TTL_MS, TRENDS_CACHE_KEY} from "@/server/core/cache/cache-keys";
import {mediaTypeApiIdSchema, mediaTypeMediaIdSchema} from "@/shared/schemas/common.schema";
import {RELEASE_CALENDAR_MEDIA_TYPES, releaseCalendarRangeSchema} from "@/shared/schemas/release-calendar.schema";
import {
    editMediaDetailsSchema,
    mediaCategoryDetailsSchema,
    mediaCommunityActivitySchema,
} from "@/shared/schemas/media-details.schema";
import {
    authedProcedure,
    managerProcedure,
    mediaPublicProcedure,
    mediaReadProcedure,
    mediaWriteProcedure,
    publicAuthProcedure,
    publicProcedure,
} from "@/server/rpc/procedures";


export const mediaRouter = {
    getDetails: mediaPublicProcedure
        .input(mediaTypeMediaIdSchema)
        .handler(async ({ input: { mediaType, mediaId }, context: { currentUser } }) => {
            const mediaService = getMediaModule(mediaType).service;
            const { media, userMedia, followsData, similarMedia } = await mediaService.getMediaAndUserDetails(currentUser?.id, mediaId);
            return { media, userMedia, followsData, similarMedia };
        }),

    getCommunityActivity: publicAuthProcedure
        .input(mediaCommunityActivitySchema)
        .handler(({ input: { mediaType, mediaId, search }, context: { currentUser } }) => {
            return getMediaModule(mediaType).service.getMediaCommunityActivity(toActor(currentUser), mediaId, search);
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
            return getMediaModule(mediaType).service.getMediaCategoryDetails(category, name, filters, currentUser?.id);
        }),

    refreshDetails: authedProcedure
        .input(mediaTypeMediaIdSchema)
        .handler(async ({ input: { mediaType, mediaId }, context: { currentUser }, errors }) => {
            const mediaModule = getMediaModule(mediaType);
            const mediaService = mediaModule.service;
            const ingestionService = mediaModule.getIngestionService();
            const isManagerOrAbove = hasRequiredRole(toActor(currentUser), RoleType.MANAGER);

            if (!isManagerOrAbove && mediaType === MediaType.BOOKS) {
                throw errors.BAD_REQUEST({ message: "Unauthorized to refresh book metadata." });
            }

            const media = mediaService.findById(mediaId);
            if (!media) {
                throw errors.BAD_REQUEST({ message: "Media not found, cannot refresh metadata." });
            }

            if (mediaType === MediaType.BOOKS && isManualBookId(media.apiId)) {
                throw errors.BAD_REQUEST({ message: "Manually added books do not have Google Books metadata to refresh." });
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

            return getMediaModule(MediaType.GAMES).service.getCompatiblePlatforms(mediaId);
        }),

    getEditableDetails: managerProcedure
        .input(mediaTypeMediaIdSchema)
        .handler(async ({ input: { mediaType, mediaId } }) => {
            return await getMediaModule(mediaType).service.getMediaEditableFields(mediaId);
        }),

    updateEditableDetails: managerProcedure
        .input(editMediaDetailsSchema)
        .handler(({ input: { mediaType, mediaId, payload } }) => {
            return getMediaModule(mediaType).service.updateMediaEditableFields(mediaId, payload);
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
                const [gamesTrends, seriesTrends, moviesTrends] = await Promise.all([
                    getMediaModule(MediaType.GAMES).getExternalProvider().getTrends(),
                    getMediaModule(MediaType.SERIES).getExternalProvider().getTrends(),
                    getMediaModule(MediaType.MOVIES).getExternalProvider().getTrends(),
                ]);

                return { gamesTrends, seriesTrends, moviesTrends };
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
                getMediaModule(mediaType).service.getReleaseCalendarMedia(currentUser.id, input),
            );

            return {
                mediaTypes,
                items: releases.flat(),
            };
        }),
};
