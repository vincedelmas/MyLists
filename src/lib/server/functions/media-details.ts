import {logger} from "@/lib/server/core/logger";
import {createServerFn} from "@tanstack/react-start";
import {MediaType, RoleType} from "@/lib/utils/enums";
import {getContainer} from "@/lib/server/core/container";
import {FormattedError} from "@/lib/utils/error-classes";
import {mediaRefreshLog} from "@/lib/server/database/schema";
import {dateFromUTCInput} from "@/lib/utils/formatting/date";
import {getDbClient} from "@/lib/server/database/async-storage";
import {hasRequiredRole, toActor} from "@/lib/server/authorization";
import {isManualBookId} from "@/lib/media-definitions/books/book.definition.server";
import {publicAuthMiddleware, requiredAuthAndManagerRoleMiddleware, requiredAuthMiddleware} from "@/lib/server/middlewares/authentication";
import {requiredMediaReadMiddleware, requiredMediaWriteMiddleware, optionalMediaAuthMiddleware} from "@/lib/server/middlewares/media-authentication";
import {
    editMediaDetailsSchema,
    externalMediaResolveSchema,
    mediaCategoryDetailsSchema,
    mediaCommunityActivitySchema,
    mediaDetailsSchema,
    mediaDetailsToEditSchema,
    mediaTypeMediaIdSchema,
    refreshMediaDetailsSchema,
} from "@/lib/schemas";


export const getMediaDetails = createServerFn({ method: "GET" })
    .middleware([optionalMediaAuthMiddleware])
    .validator(mediaDetailsSchema)
    .handler(async ({ data: { mediaType, mediaId }, context: { currentUser } }) => {
        const container = await getContainer();
        const mediaService = container.registries.mediaService.get(mediaType);

        const {
            media,
            userMedia,
            followsData,
            similarMedia,
        } = await mediaService.getMediaAndUserDetails(currentUser?.id, mediaId);

        return { media, userMedia, followsData, similarMedia };
    });


export const getMediaCommunityActivity = createServerFn({ method: "GET" })
    .middleware([publicAuthMiddleware])
    .validator(mediaCommunityActivitySchema)
    .handler(async ({ data: { mediaType, mediaId, search }, context: { currentUser } }) => {
        const container = await getContainer();
        const mediaService = container.registries.mediaService.get(mediaType);
        return mediaService.getMediaCommunityActivity(toActor(currentUser), mediaId, search);
    });


export const resolveExternalMedia = createServerFn({ method: "POST" })
    .middleware([requiredMediaWriteMiddleware])
    .validator(externalMediaResolveSchema)
    .handler(async ({ data: { mediaType, apiId } }) => {
        const container = await getContainer();
        const ingestionService = container.registries.ingestionServices.get(mediaType);
        const mediaId = await ingestionService.storeFromExternal(apiId);
        return { mediaId };
    });


export const getMediaCategoryDetails = createServerFn({ method: "GET" })
    .middleware([publicAuthMiddleware])
    .validator(mediaCategoryDetailsSchema)
    .handler(async ({ data: { mediaType, category, name, filters }, context: { currentUser } }) => {
        const container = await getContainer();
        const mediaService = container.registries.mediaService.get(mediaType);
        return mediaService.getMediaCategoryDetails(category, name, filters, currentUser?.id);
    });


export const refreshMediaDetails = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(refreshMediaDetailsSchema)
    .handler(async ({ data: { mediaType, mediaId }, context: { currentUser } }) => {
        const container = await getContainer();
        const mediaService = container.registries.mediaService.get(mediaType);
        const ingestionService = container.registries.ingestionServices.get(mediaType);
        const isManagerOrAbove = hasRequiredRole(toActor(currentUser), RoleType.MANAGER);

        if (!isManagerOrAbove && mediaType === MediaType.BOOKS) {
            throw new FormattedError("Unauthorized to refresh book metadata.");
        }

        const media = mediaService.findById(mediaId);
        if (!media) {
            throw new FormattedError("Media not found, cannot refresh metadata.");
        }

        if (mediaType === MediaType.BOOKS && isManualBookId(media.apiId)) {
            throw new FormattedError("Manually added books do not have Google Books metadata to refresh.");
        }

        if (!isManagerOrAbove && media.lastApiUpdate) {
            const lastUpdateTime = dateFromUTCInput(media.lastApiUpdate).getTime();
            const nextAvailableRefresh = lastUpdateTime + (24 * 60 * 60 * 1000); // 24 hours cooldown

            if (Date.now() < nextAvailableRefresh) {
                throw new FormattedError("You can refresh metadata once every 24 hours.");
            }
        }

        const refreshed = await ingestionService.refreshFromExternal(media.apiId);
        if (!refreshed) throw new FormattedError("Media not found, cannot refresh metadata.");

        try {
            getDbClient()
                .insert(mediaRefreshLog)
                .values({ userId: currentUser.id, mediaType, apiId: String(media.apiId) })
                .run();
        }
        catch (err) {
            logger.warn({ err, userId: currentUser.id, mediaType, apiId: media.apiId }, "Failed to log media refresh");
        }
    });


export const checkGameHltb = createServerFn({ method: "POST" })
    .middleware([publicAuthMiddleware])
    .validator(mediaTypeMediaIdSchema)
    .handler(async ({ data: { mediaType, mediaId } }) => {
        if (mediaType !== MediaType.GAMES) {
            throw new FormattedError("HLTB lookup is only available for games.");
        }

        const container = await getContainer();
        return container.registries.ingestionServices.get(MediaType.GAMES).checkMissingHltb(mediaId);
    });


export const getGameCompatiblePlatforms = createServerFn({ method: "GET" })
    .middleware([requiredMediaReadMiddleware])
    .validator(mediaTypeMediaIdSchema)
    .handler(async ({ data: { mediaType, mediaId } }) => {
        const container = await getContainer();
        const gamesService = container.registries.mediaService.get(MediaType.GAMES);

        if (mediaType !== MediaType.GAMES) {
            throw new FormattedError("Platform lookup is only available for games ;).");
        }

        return gamesService.getCompatiblePlatforms(mediaId);
    });


export const getMediaDetailsToEdit = createServerFn({ method: "GET" })
    .middleware([requiredAuthAndManagerRoleMiddleware])
    .validator(mediaDetailsToEditSchema)
    .handler(async ({ data: { mediaType, mediaId } }) => {
        const container = await getContainer();
        const mediaService = container.registries.mediaService.get(mediaType);
        return mediaService.getMediaEditableFields(mediaId);
    });


export const postEditMediaDetails = createServerFn({ method: "POST" })
    .middleware([requiredAuthAndManagerRoleMiddleware])
    .validator(editMediaDetailsSchema)
    .handler(async ({ data: { mediaType, mediaId, payload } }) => {
        const container = await getContainer();
        const mediaService = container.registries.mediaService.get(mediaType);
        return mediaService.updateMediaEditableFields(mediaId, payload);
    });
