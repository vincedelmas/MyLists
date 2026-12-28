import {toActor} from "@/server/authorization";
import type {UnlockedAchievementToast} from "@/shared/types/achievements.types";
import * as collectionReads from "@/server/domain/collections/collections.reads";
import * as collectionMutations from "@/server/domain/collections/collections.mutations";
import {mediaTypeMediaIdSchema, simpleSearchSchema, strictIdSchema} from "@/shared/schemas/common.schema";
import {
    collectionDetailsReadSchema,
    collectionMediaItemActionSchema,
    createCollectionSchema,
    updateCollectionSchema,
} from "@/shared/schemas/collections.schema";
import {authedProcedure, publicAuthProcedure} from "@/server/rpc/procedures";


export const collectionsRouter = {
    getCommunity: publicAuthProcedure
        .input(simpleSearchSchema)
        .handler(({ input: { search, page, mediaType }, context: { currentUser } }) => {
            return collectionReads.getPublicCollections({ search, page, mediaType }, toActor(currentUser));
        }),

    getMediaCommunity: publicAuthProcedure
        .input(mediaTypeMediaIdSchema)
        .handler(({ input: { mediaId, mediaType }, context: { currentUser } }) => {
            return collectionReads.getMediaCommunityCollections(mediaId, mediaType, toActor(currentUser));
        }),

    getDetails: publicAuthProcedure
        .input(collectionDetailsReadSchema)
        .handler(({ input: { collectionId, ...filters }, context: { currentUser } }) => {
            return collectionReads.getDetails(collectionId, "read", toActor(currentUser), filters);
        }),

    getFilters: publicAuthProcedure
        .input(collectionDetailsReadSchema)
        .handler(({ input: { collectionId, library }, context: { currentUser } }) => {
            return collectionReads.getFilterOptions(collectionId, toActor(currentUser), library);
        }),

    recordView: publicAuthProcedure
        .input(strictIdSchema)
        .handler(({ input: { id }, context: { currentUser } }) => {
            return collectionMutations.recordView(id, toActor(currentUser));
        }),

    getMemberships: authedProcedure
        .input(mediaTypeMediaIdSchema)
        .handler(({ input: { mediaId, mediaType }, context: { currentUser } }) => {
            return collectionReads.getUserMemberships(currentUser.id, mediaId, mediaType);
        }),

    getEditDetails: authedProcedure
        .input(strictIdSchema)
        .handler(({ input: { id }, context: { currentUser } }) => {
            return collectionReads.getDetails(id, "edit", toActor(currentUser));
        }),

    create: authedProcedure
        .input(createCollectionSchema)
        .handler(async ({ input, context: { container, currentUser } }) => {
            const collectionId = collectionMutations.create({ ...input, ownerId: currentUser.id });
            const unlockedAchievements = await container.services.achievements.evaluateTriggers(currentUser.id, "collection");

            return { id: collectionId, unlockedAchievements };
        }),

    update: authedProcedure
        .input(updateCollectionSchema)
        .handler(async ({ input, context: { container, currentUser } }) => {
            const { ownerId } = collectionMutations.update({ ...input, actor: toActor(currentUser) });
            const evaluated = await container.services.achievements.evaluateTriggers(ownerId, "collection");
            const unlockedAchievements = ownerId === currentUser.id ? evaluated : [];

            return { unlockedAchievements };
        }),

    addMedia: authedProcedure
        .input(collectionMediaItemActionSchema)
        .handler(async ({ input, context: { container, currentUser } }) => {
            const { ownerId } = collectionMutations.addMedia({ ...input, actor: toActor(currentUser) });
            const evaluated = await container.services.achievements.evaluateTriggers(ownerId, "collection");
            const unlockedAchievements = ownerId === currentUser.id ? evaluated : [];

            return { unlockedAchievements };
        }),

    removeMedia: authedProcedure
        .input(collectionMediaItemActionSchema)
        .handler(({ input, context: { currentUser } }) => {
            collectionMutations.removeMedia({ ...input, actor: toActor(currentUser) });
        }),

    delete: authedProcedure
        .input(strictIdSchema)
        .handler(({ input: { id }, context: { currentUser } }) => {
            collectionMutations.remove(id, toActor(currentUser));
        }),

    toggleLike: authedProcedure
        .input(strictIdSchema)
        .handler(async ({ input: { id }, context: { container, currentUser } }) => {
            const { ownerId, ...result } = collectionMutations.toggleLike(id, toActor(currentUser));

            let unlockedAchievements: UnlockedAchievementToast[] = [];
            if (result.isLiked && ownerId !== currentUser.id) {
                await container.services.achievements.evaluateTriggers(ownerId, "collection-like-received");
                unlockedAchievements = await container.services.achievements.evaluateTriggers(currentUser.id, "collection-like-given");
            }

            return { ...result, unlockedAchievements };
        }),

    copy: authedProcedure
        .input(strictIdSchema)
        .handler(async ({ input: { id }, context: { container, currentUser } }) => {
            const result = collectionMutations.copy(id, toActor(currentUser));
            const unlockedAchievements = await container.services.achievements.evaluateTriggers(currentUser.id, "collection");

            return { ...result, unlockedAchievements };
        }),
};
