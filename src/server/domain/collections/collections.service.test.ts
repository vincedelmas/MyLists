import {describe, expect, it, vi} from "vitest";
import {AuthorizationService, toActor} from "@/server/authorization";
import {BadRequestError, ProfileAccessDeniedError} from "@/shared/schemas/rpc-errors.schema";
import {DenialReason, MediaType, PrivacyType, RoleType} from "@/shared/utils/enums";
import type {MediaServiceRegistry} from "@/server/domain/media/media.registries";
import {CollectionsService} from "@/server/domain/collections/collections.service";
import {CollectionsRepository} from "@/server/domain/collections/collections.repository";

vi.mock("@/server/database/async-storage", () => ({
    withTransaction: <T>(action: () => T) => action(),
}));


const createService = () => {
    const collection = {
        id: 7,
        ownerId: 10,
        itemsCount: 2,
        ordered: false,
        title: "Favorites",
        description: null,
        mediaTypes: [MediaType.MOVIES],
        privacy: PrivacyType.PUBLIC as PrivacyType,
        ownerPrivacy: PrivacyType.PUBLIC,
    };

    const repository = {
        getCollectionById: vi.fn().mockReturnValue(collection),
        getCollectionItems: vi.fn().mockReturnValue([]),
        getPaginatedCollectionItems: vi.fn().mockResolvedValue({
            page: 1,
            pages: 0,
            total: 0,
            items: [],
            perPage: 24,
        }),
        getCollectionFilterOptions: vi.fn().mockResolvedValue({
            activityYears: [],
            mediaTypes: [MediaType.MOVIES],
            mediaFilters: {},
        }),
        findLikedCollection: vi.fn().mockReturnValue(null),
        incrementViewCount: vi.fn().mockResolvedValue(undefined),
        getMaxCollectionItemOrder: vi.fn().mockReturnValue(0),
        insertCollectionItem: vi.fn().mockReturnValue(undefined),
        deleteCollectionItem: vi.fn().mockReturnValue(undefined),
        updateCollection: vi.fn().mockReturnValue(undefined),
        replaceCollectionItems: vi.fn().mockReturnValue(undefined),
        deleteCollection: vi.fn().mockReturnValue(undefined),
        insertLike: vi.fn().mockReturnValue(undefined),
        incrementLikeCount: vi.fn().mockReturnValue(undefined),
        deleteLike: vi.fn().mockReturnValue(undefined),
        decrementLikeCount: vi.fn().mockReturnValue(undefined),
        createCollection: vi.fn().mockReturnValue(99),
        incrementCopyCount: vi.fn().mockReturnValue(undefined),
        getUserCollections: vi.fn().mockResolvedValue([]),
        getPaginatedUserCollections: vi.fn().mockResolvedValue({
            page: 1,
            pages: 0,
            total: 0,
            items: [],
            perPage: 12,
        }),
    } as unknown as typeof CollectionsRepository;

    const capabilities = {
        read: true,
        edit: false,
        like: true,
        copy: true,
        delete: false,
        addItem: false,
        removeItem: false,
    };
    const authorizationService = {
        decideCollection: vi.fn().mockReturnValue({ allowed: true }),
        getCollectionCapabilities: vi.fn().mockResolvedValue(capabilities),
    } as unknown as AuthorizationService;
    const mediaService = {
        getMediaDetailsByIds: vi.fn().mockResolvedValue([]),
    };
    const mediaRegistry = {
        get: vi.fn().mockReturnValue(mediaService),
    } as unknown as MediaServiceRegistry;
    const service = new CollectionsService(authorizationService, repository, mediaRegistry);

    return {
        service,
        collection,
        repository,
        capabilities,
        mediaService,
        authorizationService,
    };
};


describe("CollectionsService.getPaginatedUserCollections", () => {
    it("requests public collections before enriching previews when the profile is unavailable", async () => {
        const { repository, service } = createService();
        const actor = toActor();

        await service.getPaginatedUserCollections(10, { page: 1 }, actor, true);

        expect(repository.getPaginatedUserCollections).toHaveBeenCalledWith(10, actor, { page: 1 }, true);
    });
});


describe("CollectionsService authorization", () => {
    it("stops collection-detail loading when access is denied and preserves restricted errors", async () => {
        const { authorizationService, repository, service } = createService();
        const actor = toActor();

        vi.mocked(authorizationService.decideCollection).mockReturnValue({
            allowed: false,
            reason: DenialReason.PROFILE_RESTRICTED,
        });

        await expect(service.getCollectionDetails(7, "read", actor))
            .rejects.toMatchObject({
                code: "PROFILE_ACCESS_DENIED",
                data: { visibility: "restricted" },
            });

        expect(() => service.recordCollectionView(7, actor)).toThrow(ProfileAccessDeniedError);
        expect(() => service.searchCollectionFilters({
            collectionId: 7, mediaType: MediaType.MOVIES, field: "actors", query: "Actor",
        }, actor)).toThrow(ProfileAccessDeniedError);

        expect(repository.getCollectionItems).not.toHaveBeenCalled();
        expect(repository.getPaginatedCollectionItems).not.toHaveBeenCalled();
        expect(repository.incrementViewCount).not.toHaveBeenCalled();
        expect(authorizationService.getCollectionCapabilities).not.toHaveBeenCalled();
    });

    it("loads read-mode collection items in pages of 24", async () => {
        const { repository, service } = createService();
        const actor = toActor();

        vi.mocked(repository.getPaginatedCollectionItems).mockResolvedValue({
            page: 2,
            pages: 3,
            total: 50,
            items: [],
            perPage: 24,
        });

        const result = await service.getCollectionDetails(7, "read", actor, { page: 2 });

        expect(repository.getPaginatedCollectionItems).toHaveBeenCalledWith(7, [MediaType.MOVIES], { page: 2 }, undefined);
        expect(repository.getCollectionItems).not.toHaveBeenCalled();
        expect(result).toMatchObject({ page: 2, pages: 3, total: 50, perPage: 24 });
        expect(repository.incrementViewCount).not.toHaveBeenCalled();
        await service.recordCollectionView(7, actor);
        expect(repository.incrementViewCount).toHaveBeenCalledExactlyOnceWith(7);
    });

    it("loads lazy facet options after authorization without counting another page view", async () => {
        const { repository, authorizationService, collection, service } = createService();
        const actor = toActor({ id: 20, role: RoleType.USER });
        await service.getCollectionFilterOptions(7, actor);
        expect(authorizationService.decideCollection).toHaveBeenCalledWith(actor, "read", collection);
        expect(repository.getCollectionFilterOptions).toHaveBeenCalledWith(7, [MediaType.MOVIES], 20, undefined);
        expect(repository.incrementViewCount).not.toHaveBeenCalled();
    });

    it("keeps all items available in edit mode without counting a page view", async () => {
        const { repository, service } = createService();
        const actor = toActor({ id: 10, role: RoleType.USER });

        await service.getCollectionDetails(7, "edit", actor);

        expect(repository.getCollectionItems).toHaveBeenCalledWith(7);
        expect(repository.getPaginatedCollectionItems).not.toHaveBeenCalled();
        expect(repository.incrementViewCount).not.toHaveBeenCalled();
    });

    it("rejects collection updates before any write for unauthorized viewers", async () => {
        const { repository, service } = createService();
        const actor = toActor({ id: 20, role: RoleType.USER });

        await expect(() => service.updateCollection({
            actor,
            collectionId: 7,
            title: "Changed",
            ordered: false,
            privacy: PrivacyType.PUBLIC,
            items: [{ mediaType: MediaType.MOVIES, mediaId: 1 }],
        })).toThrow(BadRequestError);

        expect(repository.updateCollection).not.toHaveBeenCalled();
        expect(repository.replaceCollectionItems).not.toHaveBeenCalled();
    });

    it("rejects owner-only item mutations before any write", async () => {
        const { repository, service } = createService();
        const actor = toActor({ id: 20, role: RoleType.MANAGER });
        const params = {
            actor,
            mediaId: 1,
            mediaType: MediaType.MOVIES,
            collectionId: 7,
        };

        await expect(() => service.addMediaToCollection(params)).toThrow(BadRequestError);
        await expect(() => service.removeMediaFromCollection(params)).toThrow(BadRequestError);

        expect(repository.getMaxCollectionItemOrder).not.toHaveBeenCalled();
        expect(repository.insertCollectionItem).not.toHaveBeenCalled();
        expect(repository.deleteCollectionItem).not.toHaveBeenCalled();
    });

    it("rejects manager updates and deletes for private collections before writing", async () => {
        const { collection, repository, service } = createService();
        const actor = toActor({ id: 20, role: RoleType.MANAGER });
        collection.privacy = PrivacyType.PRIVATE;

        await expect(() => service.updateCollection({
            actor,
            collectionId: 7,
            title: "Changed",
            ordered: false,
            privacy: PrivacyType.PRIVATE,
            items: [{ mediaType: MediaType.MOVIES, mediaId: 1 }],
        })).toThrow(BadRequestError);
        await expect(() => service.deleteCollection(7, actor)).toThrow(BadRequestError);

        expect(repository.updateCollection).not.toHaveBeenCalled();
        expect(repository.replaceCollectionItems).not.toHaveBeenCalled();
        expect(repository.deleteCollection).not.toHaveBeenCalled();
    });

    it("allows admin updates and deletes for private collections", async () => {
        const { collection, repository, service } = createService();
        const actor = toActor({ id: 30, role: RoleType.ADMIN });
        collection.privacy = PrivacyType.PRIVATE;

        await service.updateCollection({
            actor,
            collectionId: 7,
            title: "Moderated",
            ordered: false,
            privacy: PrivacyType.PRIVATE,
            items: [{ mediaType: MediaType.MOVIES, mediaId: 1 }],
        });
        await service.deleteCollection(7, actor);

        expect(repository.updateCollection).toHaveBeenCalledOnce();
        expect(repository.replaceCollectionItems).toHaveBeenCalledOnce();
        expect(repository.deleteCollection).toHaveBeenCalledWith(7);
    });

    it("does not alter likes when the interaction policy denies access", async () => {
        const { authorizationService, repository, service } = createService();
        const actor = toActor({ id: 20, role: RoleType.USER });

        vi.mocked(authorizationService.decideCollection).mockReturnValue({
            allowed: false,
            reason: DenialReason.RESOURCE_PRIVATE,
        });

        await expect(() => service.toggleLike(7, actor)).toThrow(ProfileAccessDeniedError);

        expect(repository.findLikedCollection).not.toHaveBeenCalled();
        expect(repository.insertLike).not.toHaveBeenCalled();
        expect(repository.deleteLike).not.toHaveBeenCalled();
    });

    it("does not copy collection data when the interaction policy denies access", async () => {
        const { authorizationService, repository, service } = createService();
        const actor = toActor({ id: 20, role: RoleType.USER });

        vi.mocked(authorizationService.decideCollection).mockReturnValue({
            allowed: false,
            reason: DenialReason.RESOURCE_PRIVATE,
        });

        await expect(() => service.copyCollection(7, actor)).toThrow(ProfileAccessDeniedError);

        expect(repository.getCollectionItems).not.toHaveBeenCalled();
        expect(repository.createCollection).not.toHaveBeenCalled();
        expect(repository.incrementCopyCount).not.toHaveBeenCalled();
    });
});
