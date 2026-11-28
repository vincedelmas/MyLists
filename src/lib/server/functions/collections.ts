import {toActor} from "@/lib/server/authorization";
import {AchievementCategory} from "@/lib/utils/enums";
import {createServerFn} from "@tanstack/react-start";
import {getContainer} from "@/lib/server/core/container";
import type {UnlockedAchievementToast} from "@/lib/types/achievements.types";
import {publicAuthMiddleware, requiredAuthMiddleware} from "@/lib/server/middlewares/authentication";
import {
    collectionDetailsReadSchema,
    collectionFilterSearchSchema,
    collectionIdSchema,
    collectionMediaItemActionSchema,
    collectionsBrowseFiltersSchema,
    createCollectionSchema,
    mediaTypeMediaIdSchema,
    updateCollectionSchema
} from "@/lib/schemas";


export const getCommunityCollections = createServerFn({ method: "GET" })
    .middleware([publicAuthMiddleware])
    .validator(collectionsBrowseFiltersSchema)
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
    .handler(async ({ data: { collectionId, includeFilterOptions, ...filters }, context: { currentUser } }) => {
        const container = await getContainer();
        const collectionService = container.services.collections;
        return collectionService.getCollectionDetails(collectionId, "read", toActor(currentUser), filters, includeFilterOptions);
    });


export const getCollectionSearchFilters = createServerFn({ method: "GET" })
    .middleware([publicAuthMiddleware])
    .validator(collectionFilterSearchSchema)
    .handler(async ({ data, context: { currentUser } }) => {
        const container = await getContainer();
        return container.services.collections.searchCollectionFilters(data, toActor(currentUser));
    });


export const postRecordCollectionView = createServerFn({ method: "POST" })
    .middleware([publicAuthMiddleware])
    .validator(collectionIdSchema)
    .handler(async ({ data: { collectionId }, context: { currentUser } }) => {
        const container = await getContainer();
        return container.services.collections.recordCollectionView(collectionId, toActor(currentUser));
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
    .validator(collectionIdSchema)
    .handler(async ({ data: { collectionId }, context: { currentUser } }) => {
        const container = await getContainer();
        const collectionService = container.services.collections;
        return collectionService.getCollectionDetails(collectionId, "edit", toActor(currentUser));
    });


export const postCreateCollection = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(createCollectionSchema)
    .handler(async ({ data, context: { currentUser } }) => {
        const container = await getContainer();
        const collectionService = container.services.collections;
        const collectionId = collectionService.createCollection({ ...data, ownerId: currentUser.id });
        const unlockedAchievements = await container.services.achievements.evaluateUserCategories(currentUser.id, [AchievementCategory.COMMUNITY], ["collection"]);

        return { id: collectionId, unlockedAchievements };
    });


export const postUpdateCollection = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(updateCollectionSchema)
    .handler(async ({ data, context: { currentUser } }) => {
        const container = await getContainer();
        const collectionService = container.services.collections;
        const { ownerId } = collectionService.updateCollection({ ...data, actor: toActor(currentUser) });
        const evaluated = await container.services.achievements.evaluateUserCategories(ownerId, [AchievementCategory.COMMUNITY], ["collection"]);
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
        const evaluated = await container.services.achievements.evaluateUserCategories(ownerId, [AchievementCategory.COMMUNITY], ["collection"]);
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
    .validator(collectionIdSchema)
    .handler(async ({ data: { collectionId }, context: { currentUser } }) => {
        const container = await getContainer();
        const collectionService = container.services.collections;
        collectionService.deleteCollection(collectionId, toActor(currentUser));
    });


export const postToggleCollectionLike = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(collectionIdSchema)
    .handler(async ({ data: { collectionId }, context: { currentUser } }) => {
        const container = await getContainer();
        const collectionService = container.services.collections;
        const result = collectionService.toggleLike(collectionId, toActor(currentUser));
        let unlockedAchievements: UnlockedAchievementToast[] = [];
        if (result.isLiked) {
            const collection = container.repositories.collections.getCollectionById(collectionId);
            if (collection && collection.ownerId !== currentUser.id) {
                await container.services.achievements.evaluateUserCategories(collection.ownerId, [AchievementCategory.COMMUNITY], ["collection-like-received"]);
                unlockedAchievements = await container.services.achievements.evaluateUserCategories(currentUser.id, [AchievementCategory.COMMUNITY], ["collection-like-given"]);
            }
        }
        return { ...result, unlockedAchievements };
    });


export const postCopyCollection = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(collectionIdSchema)
    .handler(async ({ data: { collectionId }, context: { currentUser } }) => {
        const container = await getContainer();
        const collectionService = container.services.collections;
        const result = collectionService.copyCollection(collectionId, toActor(currentUser));
        const unlockedAchievements = await container.services.achievements.evaluateUserCategories(currentUser.id, [AchievementCategory.COMMUNITY], ["collection"]);

        return { ...result, unlockedAchievements };
    });
