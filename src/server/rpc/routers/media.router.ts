import {logger} from "@/server/core/logger";
import {MediaType, RoleType} from "@/shared/utils/enums";
import {mediaRefreshLog} from "@/server/database/schema";
import {getDbClient} from "@/server/database/async-storage";
import {createBookSchema} from "@/shared/schemas/books.schema";
import {dateFromUTCInput} from "@/shared/utils/formatting/date";
import {hasRequiredRole, toActor} from "@/server/authorization";
import * as accountReads from "@/server/domain/account/account.reads";
import {getActiveMediaTypes} from "@/shared/utils/media/list-activation";
import {isManualBookId} from "@/server/media-definitions/books.definition";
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
        .handler(async ({ input: { mediaType, mediaId }, context: { container, currentUser } }) => {
            const mediaService = container.registries.mediaService.get(mediaType);
            const { media, userMedia, followsData, similarMedia } = await mediaService.getMediaAndUserDetails(currentUser?.id, mediaId);
            return { media, userMedia, followsData, similarMedia };
        }),

    getCommunityActivity: publicAuthProcedure
        .input(mediaCommunityActivitySchema)
        .handler(({ input: { mediaType, mediaId, search }, context: { container, currentUser } }) => {
            return container.registries.mediaService.get(mediaType).getMediaCommunityActivity(toActor(currentUser), mediaId, search);
        }),

    resolveExternal: mediaWriteProcedure
        .input(mediaTypeApiIdSchema)
        .handler(async ({ input: { mediaType, apiId }, context: { container } }) => {
            const mediaId = await container.registries.ingestionServices.get(mediaType).storeFromExternal(apiId);
            return { mediaId };
        }),

    getCategoryDetails: publicAuthProcedure
        .input(mediaCategoryDetailsSchema)
        .handler(({ input: { mediaType, category, name, filters }, context: { container, currentUser } }) => {
            return container.registries.mediaService.get(mediaType).getMediaCategoryDetails(category, name, filters, currentUser?.id);
        }),

    refreshDetails: authedProcedure
        .input(mediaTypeMediaIdSchema)
        .handler(async ({ input: { mediaType, mediaId }, context: { container, currentUser }, errors }) => {
            const mediaService = container.registries.mediaService.get(mediaType);
            const ingestionService = container.registries.ingestionServices.get(mediaType);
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
                getDbClient()
                    .insert(mediaRefreshLog)
                    .values({ userId: currentUser.id, mediaType, apiId: String(media.apiId) })
                    .run();
            }
            catch (err) {
                logger.warn({ err, userId: currentUser.id, mediaType, apiId: media.apiId }, "Failed to log media refresh");
            }
        }),

    checkGameHltb: publicProcedure
        .input(mediaTypeMediaIdSchema)
        .handler(({ input: { mediaType, mediaId }, context: { container }, errors }) => {
            if (mediaType !== MediaType.GAMES) {
                throw errors.BAD_REQUEST({ message: "HLTB lookup is only available for games." });
            }

            return container.registries.ingestionServices.get(MediaType.GAMES).checkMissingHltb(mediaId);
        }),

    getGamePlatforms: mediaReadProcedure
        .input(mediaTypeMediaIdSchema)
        .handler(({ input: { mediaType, mediaId }, context: { container }, errors }) => {
            if (mediaType !== MediaType.GAMES) {
                throw errors.BAD_REQUEST({ message: "Platform lookup is only available for games ;)." });
            }

            return container.registries.mediaService.get(MediaType.GAMES).getCompatiblePlatforms(mediaId);
        }),

    getEditableDetails: managerProcedure
        .input(mediaTypeMediaIdSchema)
        .handler(async ({ input: { mediaType, mediaId }, context: { container } }) => {
            return await container.registries.mediaService.get(mediaType).getMediaEditableFields(mediaId);
        }),

    updateEditableDetails: managerProcedure
        .input(editMediaDetailsSchema)
        .handler(({ input: { mediaType, mediaId, payload }, context: { container } }) => {
            return container.registries.mediaService.get(mediaType).updateMediaEditableFields(mediaId, payload);
        }),

    createBook: mediaWriteProcedure
        .input(createBookSchema)
        .handler(async ({ input, context: { container, currentUser } }) => {
            const { mediaId, status } = await container.services.mediaTracking.createManualBook(currentUser.id, input);

            const unlockedAchievements = await container.services.achievements.evaluateEvent(currentUser.id, {
                status,
                mediaId,
                type: "media-added",
                mediaType: MediaType.BOOKS,
            });

            return { mediaId, unlockedAchievements };
        }),

    getTrends: publicProcedure.handler(({ context: { container } }) => {
        return container.cacheManager.wrap(
            TRENDS_CACHE_KEY,
            async () => {
                const registry = container.registries.externalProviders;

                const [gamesTrends, seriesTrends, moviesTrends] = await Promise.all([
                    registry.get(MediaType.GAMES).getTrends(),
                    registry.get(MediaType.SERIES).getTrends(),
                    registry.get(MediaType.MOVIES).getTrends(),
                ]);

                return { gamesTrends, seriesTrends, moviesTrends };
            },
            { ttl: ONE_DAY_CACHE_TTL_MS },
        );
    }),

    getReleaseCalendar: authedProcedure
        .input(releaseCalendarRangeSchema)
        .handler(({ input, context: { container, currentUser } }) => {
            const settings = accountReads.getMinimalUserSettings(currentUser.id);
            const activeMediaTypes = new Set(getActiveMediaTypes(settings));

            const mediaTypes = RELEASE_CALENDAR_MEDIA_TYPES.filter(type => activeMediaTypes.has(type));
            const releases = mediaTypes.map(mediaType =>
                container.registries.mediaService.get(mediaType).getReleaseCalendarMedia(currentUser.id, input),
            );

            return {
                mediaTypes,
                items: releases.flat(),
            };
        }),
};
