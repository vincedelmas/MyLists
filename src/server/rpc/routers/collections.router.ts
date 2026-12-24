import {toActor} from "@/server/authorization";
import type {UnlockedAchievementToast} from "@/shared/types/achievements.types";
import {mediaTypeMediaIdSchema, simpleSearchSchema, strictIdSchema} from "@/shared/schemas/common.schema";
import {
    collectionDetailsReadSchema,
    collectionMediaItemActionSchema,
    createCollectionSchema,
    updateCollectionSchema,
} from "@/shared/schemas/collections.schema";
import {profileAccessErrorMap} from "@/shared/schemas/rpc-errors.schema";
import {authedProcedure, publicAuthProcedure} from "@/server/rpc/procedures";


export const collectionsRouter = {
    getCommunity: publicAuthProcedure
        .input(simpleSearchSchema)
        .handler(({ input: { search, page, mediaType }, context: { container, currentUser } }) => {
            return container.services.collections.getPublicCollections({ search, page, mediaType }, toActor(currentUser));
        }),

    getMediaCommunity: publicAuthProcedure
        .input(mediaTypeMediaIdSchema)
        .handler(({ input: { mediaId, mediaType }, context: { container, currentUser } }) => {
            return container.services.collections.getMediaCommunityCollections(mediaId, mediaType, toActor(currentUser));
        }),

    getDetails: publicAuthProcedure
        .errors(profileAccessErrorMap)
        .input(collectionDetailsReadSchema)
        .handler(({ input: { collectionId, ...filters }, context: { container, currentUser } }) => {
            return container.services.collections.getCollectionDetails(collectionId, "read", toActor(currentUser), filters);
        }),

    getFilters: publicAuthProcedure
        .errors(profileAccessErrorMap)
        .input(collectionDetailsReadSchema)
        .handler(({ input: { collectionId, library }, context: { container, currentUser } }) => {
            return container.services.collections.getCollectionFilterOptions(collectionId, toActor(currentUser), library);
        }),

    recordView: publicAuthProcedure
        .errors(profileAccessErrorMap)
        .input(strictIdSchema)
        .handler(({ input: { id }, context: { container, currentUser } }) => {
            return container.services.collections.recordCollectionView(id, toActor(currentUser));
        }),

    getMemberships: authedProcedure
        .input(mediaTypeMediaIdSchema)
        .handler(({ input: { mediaId, mediaType }, context: { container, currentUser } }) => {
            return container.services.collections.getUserCollectionMemberships(currentUser.id, mediaId, mediaType);
        }),

    getEditDetails: authedProcedure
        .errors(profileAccessErrorMap)
        .input(strictIdSchema)
        .handler(({ input: { id }, context: { container, currentUser } }) => {
            return container.services.collections.getCollectionDetails(id, "edit", toActor(currentUser));
        }),

    create: authedProcedure
        .input(createCollectionSchema)
        .handler(async ({ input, context: { container, currentUser } }) => {
            const collectionId = container.services.collections.createCollection({ ...input, ownerId: currentUser.id });
            const unlockedAchievements = await container.services.achievements.evaluateTriggers(currentUser.id, "collection");

            return { id: collectionId, unlockedAchievements };
        }),

    update: authedProcedure
        .input(updateCollectionSchema)
        .handler(async ({ input, context: { container, currentUser } }) => {
            const { ownerId } = container.services.collections.updateCollection({ ...input, actor: toActor(currentUser) });
            const evaluated = await container.services.achievements.evaluateTriggers(ownerId, "collection");
            const unlockedAchievements = ownerId === currentUser.id ? evaluated : [];

            return { unlockedAchievements };
        }),

    addMedia: authedProcedure
        .input(collectionMediaItemActionSchema)
        .handler(async ({ input, context: { container, currentUser } }) => {
            const { ownerId } = container.services.collections.addMediaToCollection({ ...input, actor: toActor(currentUser) });
            const evaluated = await container.services.achievements.evaluateTriggers(ownerId, "collection");
            const unlockedAchievements = ownerId === currentUser.id ? evaluated : [];

            return { unlockedAchievements };
        }),

    removeMedia: authedProcedure
        .input(collectionMediaItemActionSchema)
        .handler(({ input, context: { container, currentUser } }) => {
            container.services.collections.removeMediaFromCollection({ ...input, actor: toActor(currentUser) });
        }),

    delete: authedProcedure
        .input(strictIdSchema)
        .handler(({ input: { id }, context: { container, currentUser } }) => {
            container.services.collections.deleteCollection(id, toActor(currentUser));
        }),

    toggleLike: authedProcedure
        .errors(profileAccessErrorMap)
        .input(strictIdSchema)
        .handler(async ({ input: { id }, context: { container, currentUser } }) => {
            const { ownerId, ...result } = container.services.collections.toggleLike(id, toActor(currentUser));

            let unlockedAchievements: UnlockedAchievementToast[] = [];
            if (result.isLiked && ownerId !== currentUser.id) {
                await container.services.achievements.evaluateTriggers(ownerId, "collection-like-received");
                unlockedAchievements = await container.services.achievements.evaluateTriggers(currentUser.id, "collection-like-given");
            }

            return { ...result, unlockedAchievements };
        }),

    copy: authedProcedure
        .errors(profileAccessErrorMap)
        .input(strictIdSchema)
        .handler(async ({ input: { id }, context: { container, currentUser } }) => {
            const result = container.services.collections.copyCollection(id, toActor(currentUser));
            const unlockedAchievements = await container.services.achievements.evaluateTriggers(currentUser.id, "collection");

            return { ...result, unlockedAchievements };
        }),
};
