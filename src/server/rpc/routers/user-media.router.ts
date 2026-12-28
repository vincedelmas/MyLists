import {MediaType, TagAction} from "@/shared/utils/enums";
import {decideProfile, toActor} from "@/server/authorization";
import * as accountReads from "@/server/domain/account/account.reads";
import {updateUserBookDetailsSchema} from "@/shared/schemas/books.schema";
import {resolveMediaTypeActive} from "@/shared/utils/media/list-activation";
import * as updateHistoryReads from "@/server/domain/tracking/update-history.reads";
import * as updateHistoryMutations from "@/server/domain/tracking/update-history.mutations";
import {ActivityCorrectionRequired} from "@/server/domain/tracking/monthly-activity.service";
import {mediaCoverUpdateSchema, mediaTypeMediaIdSchema, mediaTypeSchema} from "@/shared/schemas/common.schema";
import {
    addMediaToListSchema,
    deleteUserUpdatesSchema,
    editUserTagSchema,
    tvSeasonsQuerySchema,
    updateUserMediaNotificationsSchema,
    updateUserMediaSchema,
} from "@/shared/schemas/user-media.schema";
import {
    authedProcedure,
    mediaPublicProcedure,
    mediaReadProcedure,
    mediaWriteProcedure,
} from "@/server/rpc/procedures";


export const userMediaRouter = {
    getHistory: mediaReadProcedure
        .input(mediaTypeMediaIdSchema)
        .handler(({ input: { mediaType, mediaId }, context: { currentUser } }) => {
            return updateHistoryReads.getUserMediaHistory(currentUser.id, mediaType, mediaId);
        }),

    add: mediaWriteProcedure
        .input(addMediaToListSchema)
        .handler(async ({ input: { mediaType, mediaId, status }, context: { container, currentUser } }) => {
            const newState = container.services.mediaTracking.addMediaToList({ mediaType, mediaId, status, userId: currentUser.id });
            const unlockedAchievements = await container.services.achievements.evaluateEvent(currentUser.id, {
                mediaId,
                mediaType,
                type: "media-added",
                status: newState.status,
            });

            return { ...newState, unlockedAchievements };
        }),

    update: mediaWriteProcedure
        .input(updateUserMediaSchema)
        .handler(async ({ input, context: { container, currentUser } }) => {
            try {
                const saved = container.services.mediaTracking.updateUserMedia({ ...input, userId: currentUser.id });

                const seasons = input.mediaType === MediaType.SERIES || input.mediaType === MediaType.ANIME
                    ? container.registries.mediaService.get(input.mediaType).getUserSeasons(currentUser.id, input.mediaId)
                    : undefined;

                const unlockedAchievements = await container.services.achievements.evaluateEvent(currentUser.id, {
                    type: "media-updated",
                    mediaId: input.mediaId,
                    mediaType: input.mediaType,
                    updateType: input.payload.type,
                    status: saved.userMedia.status,
                    loggedAt: "loggedAt" in input.payload ? input.payload.loggedAt : undefined,
                    statusChanged: saved.statusChanged,
                });

                return {
                    kind: "saved" as const,
                    ...saved,
                    seasons,
                    unlockedAchievements,
                    history: updateHistoryReads.getUserMediaHistory(currentUser.id, input.mediaType, input.mediaId),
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
        }),

    updateNotifications: mediaWriteProcedure
        .input(updateUserMediaNotificationsSchema)
        .handler(({ input, context: { container, currentUser } }) => {
            return container.registries.mediaService
                .get(input.mediaType)
                .updateUserMediaNotifications(currentUser.id, input.mediaId, input.releaseNotificationsEnabled);
        }),

    updateCustomCover: mediaWriteProcedure
        .input(mediaCoverUpdateSchema)
        .handler(async ({ input, context: { container, currentUser } }) => {
            const { mediaType } = input;
            const mediaService = container.registries.mediaService.get(mediaType);
            const updated = await mediaService.updateUserCustomCover(currentUser.id, input);

            const unlockedAchievements = updated.customCover
                ? await container.services.achievements.evaluateTriggers(
                    currentUser.id,
                    "custom-cover",
                    { mediaType, mediaId: input.mediaId },
                )
                : [];

            return { ...updated, unlockedAchievements };
        }),

    remove: authedProcedure
        .input(mediaTypeMediaIdSchema)
        .handler(({ input: { mediaType, mediaId }, context: { container, currentUser } }) => {
            container.services.mediaTracking.removeMediaFromList({ mediaType, mediaId, userId: currentUser.id });
        }),

    deleteUpdates: authedProcedure
        .input(deleteUserUpdatesSchema)
        .handler(({ input: { updateIds, returnData }, context: { currentUser } }) => {
            return updateHistoryMutations.deleteUserUpdates(currentUser.id, updateIds, returnData);
        }),

    getTagNames: mediaReadProcedure
        .input(mediaTypeSchema)
        .handler(({ input: { mediaType }, context: { container, currentUser } }) => {
            return container.registries.mediaService.get(mediaType).getTagNames(currentUser.id);
        }),

    editTag: mediaWriteProcedure
        .input(editUserTagSchema)
        .handler(async ({ input: { mediaType, mediaId, tag, action }, context: { container, currentUser } }) => {
            const mediaService = container.registries.mediaService.get(mediaType);

            const savedTag = mediaService.editUserTag(currentUser.id, tag, action, mediaId);
            const unlockedAchievements = action === TagAction.ADD || action === TagAction.RENAME
                ? await container.services.achievements.evaluateTriggers(currentUser.id, "tag")
                : [];

            return { tag: savedTag, tagNames: await mediaService.getTagNames(currentUser.id), unlockedAchievements };
        }),

    updateBookDetails: mediaWriteProcedure
        .input(updateUserBookDetailsSchema)
        .handler(async ({ input, context: { container, currentUser } }) => {
            const result = container.services.mediaTracking.updateUserBookCustomDetails(currentUser.id, input);

            const unlockedAchievements = await container.services.achievements.evaluateTriggers(
                currentUser.id,
                "book-details",
                { mediaType: MediaType.BOOKS, mediaId: input.mediaId },
            );

            return { ...result, unlockedAchievements };
        }),

    getTvSeasons: mediaPublicProcedure
        .input(tvSeasonsQuerySchema)
        .handler(({ input: { userId, mediaId, mediaType }, context: { container, currentUser }, errors }) => {
            // Owners can edit from details
            if (currentUser?.id !== userId) {
                const owner = accountReads.findById(userId);
                if (!owner || !resolveMediaTypeActive(owner.userMediaSettings, mediaType)) throw errors.NOT_FOUND();

                const decision = decideProfile(toActor(currentUser), owner);
                if (!decision.allowed) throw errors.NOT_FOUND();
            }

            return container.registries.mediaService.get(mediaType).getUserSeasons(userId, mediaId);
        }),
};
