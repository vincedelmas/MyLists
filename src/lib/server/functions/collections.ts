import {toActor} from "@/lib/server/authorization";
import {createServerFn} from "@tanstack/react-start";
import {getContainer} from "@/lib/server/core/container";
import type {UnlockedAchievementToast} from "@/lib/types/achievements.types";
import {publicAuthMiddleware, requiredAuthMiddleware} from "@/lib/server/middlewares/authentication";
import {
    collectionDetailsReadSchema,
    collectionMediaItemActionSchema,
    createCollectionSchema,
    updateCollectionSchema,
} from "@/lib/schemas/collections.schema";
import {mediaTypeMediaIdSchema, simpleSearchSchema, strictIdSchema} from "@/lib/schemas/common.schema";


export const getCommunityCollections = createServerFn({ method: "GET" })
    .middleware([publicAuthMiddleware])
    .validator(simpleSearchSchema)
    .handler(async ({ data: { search, page, mediaType }, context: { currentUser } }) => {
        const container = await getContainer();
        const collectionService = container.services.collections;
        return collectionService.getPublicCollections({ search, page, mediaType }, toActor(currentUser));
    });


export const getMediaCommunityCollections = createServerFn({ method: "GET" })
    .middleware([publicAuthMiddleware])
    .validator(mediaTypeMediaIdSchema)
    .handler(async ({ data: { mediaId, mediaType }, context: { currentUser } }) => {
        const container = await getContainer();
        const collectionService = container.services.collections;
        return collectionService.getMediaCommunityCollections(mediaId, mediaType, toActor(currentUser));
    });


export const getReadCollectionDetails = createServerFn({ method: "GET" })
    .middleware([publicAuthMiddleware])
    .validator(collectionDetailsReadSchema)
    .handler(async ({ data: { collectionId, ...filters }, context: { currentUser } }) => {
        const container = await getContainer();
        const collectionService = container.services.collections;
        return collectionService.getCollectionDetails(collectionId, "read", toActor(currentUser), filters);
    });


export const getCollectionFilters = createServerFn({ method: "GET" })
    .middleware([publicAuthMiddleware])
    .validator(collectionDetailsReadSchema)
    .handler(async ({ data: { collectionId, library }, context: { currentUser } }) => {
        const container = await getContainer();
        return container.services.collections.getCollectionFilterOptions(collectionId, toActor(currentUser), library);
    });


export const postRecordCollectionView = createServerFn({ method: "POST" })
    .middleware([publicAuthMiddleware])
    .validator(strictIdSchema)
    .handler(async ({ data: { id }, context: { currentUser } }) => {
        const container = await getContainer();
        return container.services.collections.recordCollectionView(id, toActor(currentUser));
    });


export const getUserCollectionMemberships = createServerFn({ method: "GET" })
    .middleware([requiredAuthMiddleware])
    .validator(mediaTypeMediaIdSchema)
    .handler(async ({ data: { mediaId, mediaType }, context: { currentUser } }) => {
        const container = await getContainer();
        const collectionService = container.services.collections;
        return collectionService.getUserCollectionMemberships(currentUser.id, mediaId, mediaType);
    });


export const getEditCollectionDetails = createServerFn({ method: "GET" })
    .middleware([requiredAuthMiddleware])
    .validator(strictIdSchema)
    .handler(async ({ data: { id }, context: { currentUser } }) => {
        const container = await getContainer();
        const collectionService = container.services.collections;
        return collectionService.getCollectionDetails(id, "edit", toActor(currentUser));
    });


export const postCreateCollection = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(createCollectionSchema)
    .handler(async ({ data, context: { currentUser } }) => {
        const container = await getContainer();
        const collectionService = container.services.collections;
        const collectionId = collectionService.createCollection({ ...data, ownerId: currentUser.id });
        const unlockedAchievements = await container.services.achievements.evaluateTriggers(currentUser.id, "collection");

        return { id: collectionId, unlockedAchievements };
    });


export const postUpdateCollection = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(updateCollectionSchema)
    .handler(async ({ data, context: { currentUser } }) => {
        const container = await getContainer();
        const collectionService = container.services.collections;
        const { ownerId } = collectionService.updateCollection({ ...data, actor: toActor(currentUser) });

        const evaluated = await container.services.achievements.evaluateTriggers(ownerId, "collection");
        const unlockedAchievements = ownerId === currentUser.id ? evaluated : [];

        return { unlockedAchievements };
    });


export const postAddMediaToCollection = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(collectionMediaItemActionSchema)
    .handler(async ({ data, context: { currentUser } }) => {
        const container = await getContainer();
        const collectionService = container.services.collections;
        const { ownerId } = collectionService.addMediaToCollection({ ...data, actor: toActor(currentUser) });

        const evaluated = await container.services.achievements.evaluateTriggers(ownerId, "collection");
        const unlockedAchievements = ownerId === currentUser.id ? evaluated : [];

        return { unlockedAchievements };
    });


export const postRemoveMediaFromCollection = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(collectionMediaItemActionSchema)
    .handler(async ({ data, context: { currentUser } }) => {
        const container = await getContainer();
        const collectionService = container.services.collections;
        collectionService.removeMediaFromCollection({ ...data, actor: toActor(currentUser) });
    });


export const postDeleteCollection = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(strictIdSchema)
    .handler(async ({ data: { id }, context: { currentUser } }) => {
        const container = await getContainer();
        const collectionService = container.services.collections;
        collectionService.deleteCollection(id, toActor(currentUser));
    });


export const postToggleCollectionLike = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(strictIdSchema)
    .handler(async ({ data: { id }, context: { currentUser } }) => {
        const container = await getContainer();
        const collectionService = container.services.collections;
        const { ownerId, ...result } = collectionService.toggleLike(id, toActor(currentUser));
        
        let unlockedAchievements: UnlockedAchievementToast[] = [];
        if (result.isLiked && ownerId !== currentUser.id) {
            await container.services.achievements.evaluateTriggers(ownerId, "collection-like-received");
            unlockedAchievements = await container.services.achievements.evaluateTriggers(currentUser.id, "collection-like-given");
        }

        return { ...result, unlockedAchievements };
    });


export const postCopyCollection = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(strictIdSchema)
    .handler(async ({ data: { id }, context: { currentUser } }) => {
        const container = await getContainer();
        const collectionService = container.services.collections;
        const result = collectionService.copyCollection(id, toActor(currentUser));
        const unlockedAchievements = await container.services.achievements.evaluateTriggers(currentUser.id, "collection");

        return { ...result, unlockedAchievements };
    });
