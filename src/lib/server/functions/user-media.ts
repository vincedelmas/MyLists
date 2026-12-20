import {createServerFn} from "@tanstack/react-start";
import {MediaType, TagAction} from "@/lib/utils/enums";
import {getContainer} from "@/lib/server/core/container";
import {requiredAuthMiddleware} from "@/lib/server/middlewares/authentication";
import {ActivityCorrectionRequired} from "@/lib/server/domain/tracking/monthly-activity.service";
import {requiredMediaReadMiddleware, requiredMediaWriteMiddleware} from "@/lib/server/middlewares/media-authentication";
import {mediaTypeMediaIdSchema} from "@/lib/schemas/common.schema";
import {
    addMediaToListSchema,
    deleteUserUpdatesSchema,
    editUserTagSchema,
    updateUserCustomCoverSchema,
    updateUserMediaSchema,
    updateUserMediaNotificationsSchema,
    userTagNamesSchema,
} from "@/lib/schemas/user-media.schema";


export const getUserMediaHistory = createServerFn({ method: "GET" })
    .middleware([requiredMediaReadMiddleware])
    .validator(mediaTypeMediaIdSchema)
    .handler(async ({ data: { mediaType, mediaId }, context: { currentUser } }) => {
        const updateHistoryService = await getContainer().then(c => c.services.updateHistory);
        return updateHistoryService.getUserMediaHistory(currentUser.id, mediaType, mediaId);
    });


export const postAddMediaToList = createServerFn({ method: "POST" })
    .middleware([requiredMediaWriteMiddleware])
    .validator(addMediaToListSchema)
    .handler(async ({ data: { mediaType, mediaId, status }, context: { currentUser } }) => {
        const container = await getContainer();

        const newState = container.services.mediaTracking.addMediaToList({ mediaType, mediaId, status, userId: currentUser.id });
        const unlockedAchievements = await container.services.achievements.evaluateEvent(currentUser.id, {
            mediaId,
            mediaType,
            type: "media-added",
            status: newState.status,
        });

        return { ...newState, unlockedAchievements };
    });


export const postUpdateUserMedia = createServerFn({ method: "POST" })
    .middleware([requiredMediaWriteMiddleware])
    .validator(updateUserMediaSchema)
    .handler(async ({ data, context: { currentUser } }) => {
        const container = await getContainer();

        try {
            const saved = container.services.mediaTracking.updateUserMedia({ ...data, userId: currentUser.id });

            const seasons = data.mediaType === MediaType.SERIES || data.mediaType === MediaType.ANIME
                ? container.registries.mediaService.get(data.mediaType).getUserSeasons(currentUser.id, data.mediaId)
                : undefined;

            const unlockedAchievements = await container.services.achievements.evaluateEvent(currentUser.id, {
                type: "media-updated",
                mediaId: data.mediaId,
                mediaType: data.mediaType,
                updateType: data.payload.type,
                status: saved.userMedia.status,
                loggedAt: "loggedAt" in data.payload ? data.payload.loggedAt : undefined,
                statusChanged: saved.statusChanged,
            });

            return {
                kind: "saved" as const,
                ...saved,
                seasons,
                unlockedAchievements,
                history: container.services.updateHistory.getUserMediaHistory(currentUser.id, data.mediaType, data.mediaId),
            };
        }
        catch (error) {
            if (error instanceof ActivityCorrectionRequired) {
                return {
                    preview: error.preview,
                    kind: "correction-required" as const,
                };
            }

            throw error;
        }
    });


export const postUpdateUserMediaNotifications = createServerFn({ method: "POST" })
    .middleware([requiredMediaWriteMiddleware])
    .validator(updateUserMediaNotificationsSchema)
    .handler(async ({ data, context: { currentUser } }) => {
        const container = await getContainer();
        const mediaService = container.registries.mediaService.get(data.mediaType);
        return mediaService.updateUserMediaNotifications(currentUser.id, data.mediaId, data.releaseNotificationsEnabled);
    });


export const postUpdateUserCustomCover = createServerFn({ method: "POST" })
    .middleware([requiredMediaWriteMiddleware])
    .validator((data) => {
        return updateUserCustomCoverSchema.parse(data instanceof FormData ? Object.fromEntries(data.entries()) : data);
    })
    .handler(async ({ data, context: { currentUser } }) => {
        const { mediaType } = data;

        const container = await getContainer();
        const mediaService = container.registries.mediaService.get(mediaType);
        const updated = await mediaService.updateUserCustomCover(currentUser.id, data);

        const unlockedAchievements = updated.customCover
            ? await container.services.achievements.evaluateTriggers(
                currentUser.id,
                "custom-cover",
                { mediaType, mediaId: data.mediaId },
            )
            : [];

        return { ...updated, unlockedAchievements };
    });


export const postRemoveMediaFromList = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(mediaTypeMediaIdSchema)
    .handler(async ({ data: { mediaType, mediaId }, context: { currentUser } }) => {
        const container = await getContainer();
        container.services.mediaTracking.removeMediaFromList({ mediaType, mediaId, userId: currentUser.id });
    });


export const postDeleteUserUpdates = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(deleteUserUpdatesSchema)
    .handler(async ({ data: { updateIds, returnData }, context: { currentUser } }) => {
        const updateHistoryService = await getContainer().then(c => c.services.updateHistory);
        return updateHistoryService.deleteUserUpdates(currentUser.id, updateIds, returnData);
    });


export const getUserTagNames = createServerFn({ method: "GET" })
    .middleware([requiredMediaReadMiddleware])
    .validator(userTagNamesSchema)
    .handler(async ({ data: { mediaType }, context: { currentUser } }) => {
        const container = await getContainer();
        const mediaService = container.registries.mediaService.get(mediaType);
        return mediaService.getTagNames(currentUser.id);
    });


export const postEditUserTag = createServerFn({ method: "POST" })
    .middleware([requiredMediaWriteMiddleware])
    .validator(editUserTagSchema)
    .handler(async ({ data: { mediaType, mediaId, tag, action }, context: { currentUser } }) => {
        const container = await getContainer();
        const mediaService = container.registries.mediaService.get(mediaType);

        const savedTag = mediaService.editUserTag(currentUser.id, tag, action, mediaId);
        const unlockedAchievements = action === TagAction.ADD || action === TagAction.RENAME
            ? await container.services.achievements.evaluateTriggers(currentUser.id, "tag")
            : [];

        return { tag: savedTag, tagNames: await mediaService.getTagNames(currentUser.id), unlockedAchievements };
    });
