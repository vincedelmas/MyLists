import {eq} from "drizzle-orm";
import {beforeEach, describe, expect, it, vi} from "bun:test";
import * as schema from "@/server/database/schema";
import {toActor} from "@/server/authorization";
import {getActiveTestDb, setupTestDb} from "@/server/database/test-db";
import {MediaType, PrivacyType, RoleType} from "@/shared/utils/enums";
import {BadRequestError, ProfileAccessDeniedError} from "@/shared/schemas/rpc-errors.schema";
import * as collectionReads from "./collections.reads";
import * as collectionMutations from "./collections.mutations";


vi.mock("@/server/database/db", () => ({ getDb: () => getActiveTestDb() }));


describe("collections reads & authorization", () => {
    const dbContext = setupTestDb();

    const seedExtraMovies = (count: number) => {
        const extraIds = Array.from({ length: count }, (_, index) => index + 3);
        dbContext.db.insert(schema.movies).values(extraIds.map(id => ({
            id,
            apiId: 100 + id,
            name: `Movie ${id}`,
            duration: 90,
            imageCover: `${id}.jpg`,
        }))).run();
        dbContext.db.insert(schema.collectionItems).values(extraIds.map(id => ({
            collectionId: 7,
            mediaId: id,
            mediaType: MediaType.MOVIES,
            orderIndex: id,
        }))).run();
    };

    beforeEach(() => {
        dbContext.db.insert(schema.user).values([10, 20, 30].map(id => ({
            id,
            name: `user-${id}`,
            email: `user-${id}@example.invalid`,
            emailVerified: true,
            privacy: PrivacyType.PUBLIC,
            createdAt: "2026-01-01",
            updatedAt: "2026-01-01",
        }))).run();

        dbContext.db.insert(schema.movies).values([1, 2].map(id => ({
            id,
            apiId: 100 + id,
            name: `Movie ${id}`,
            duration: 90,
            imageCover: `${id}.jpg`,
        }))).run();

        dbContext.db.insert(schema.collections).values({
            id: 7,
            ownerId: 10,
            ordered: false,
            title: "Favorites",
            description: null,
            privacy: PrivacyType.PUBLIC,
        }).run();

        dbContext.db.insert(schema.collectionItems).values([
            { collectionId: 7, mediaId: 1, mediaType: MediaType.MOVIES, orderIndex: 1 },
            { collectionId: 7, mediaId: 2, mediaType: MediaType.MOVIES, orderIndex: 2 },
        ]).run();
    });

    it("stops collection-detail loading when access is denied and preserves restricted errors", () => {
        const actor = toActor();
        dbContext.db.update(schema.user).set({ privacy: PrivacyType.RESTRICTED }).where(eq(schema.user.id, 10)).run();
        dbContext.db.update(schema.collections).set({ privacy: PrivacyType.RESTRICTED }).where(eq(schema.collections.id, 7)).run();

        expect(() => collectionReads.getDetails(7, "read", actor))
            .toThrow(expect.objectContaining({
                code: "PROFILE_ACCESS_DENIED",
                data: { visibility: "restricted" },
            }));

        expect(() => collectionMutations.recordView(7, actor)).toThrow(ProfileAccessDeniedError);
        expect(() => collectionReads.searchFilters({
            collectionId: 7, mediaType: MediaType.MOVIES, field: "actors", query: "Actor",
        }, actor)).toThrow(ProfileAccessDeniedError);

        expect(collectionReads.getById(7)!.viewCount).toBe(0);
    });

    it("loads read-mode collection items in pages of 24 without counting a view until recordView is called", () => {
        const actor = toActor();
        seedExtraMovies(48);

        const result = collectionReads.getDetails(7, "read", actor, { page: 2 });

        expect(result).toMatchObject({ page: 2, pages: 3, total: 50, perPage: 24 });
        expect(result.items).toHaveLength(24);
        expect(collectionReads.getById(7)!.viewCount).toBe(0);

        collectionMutations.recordView(7, actor);
        expect(collectionReads.getById(7)!.viewCount).toBe(1);
    });

    it("loads lazy facet options after authorization without counting another page view", () => {
        const actor = toActor({ id: 20, role: RoleType.USER });

        const options = collectionReads.getFilterOptions(7, actor);

        expect(options.mediaTypes).toEqual([MediaType.MOVIES]);
        expect(collectionReads.getById(7)!.viewCount).toBe(0);

        dbContext.db.update(schema.collections).set({ privacy: PrivacyType.PRIVATE }).where(eq(schema.collections.id, 7)).run();
        expect(() => collectionReads.getFilterOptions(7, actor)).toThrow(ProfileAccessDeniedError);
    });

    it("keeps all items available in edit mode without counting a page view", () => {
        const actor = toActor({ id: 10, role: RoleType.USER });
        seedExtraMovies(28);

        const result = collectionReads.getEditDetails(7, actor);

        expect(result.collection).toMatchObject({ title: "Favorites", ordered: false, privacy: PrivacyType.PUBLIC, description: null });
        expect(result.items).toHaveLength(30);
        expect(collectionReads.getById(7)!.viewCount).toBe(0);
    });

    it("rejects collection updates before any write for unauthorized viewers", () => {
        const actor = toActor({ id: 20, role: RoleType.USER });

        expect(() => collectionMutations.update({
            actor,
            collectionId: 7,
            title: "Changed",
            ordered: false,
            privacy: PrivacyType.PUBLIC,
            items: [{ mediaType: MediaType.MOVIES, mediaId: 1 }],
        })).toThrow(BadRequestError);

        expect(collectionReads.getById(7)).toMatchObject({ title: "Favorites", itemsCount: 2 });
    });

    it("rejects owner-only item mutations before any write", () => {
        const actor = toActor({ id: 20, role: RoleType.MANAGER });
        const params = {
            actor,
            mediaId: 1,
            mediaType: MediaType.MOVIES,
            collectionId: 7,
        };

        expect(() => collectionMutations.addMedia(params)).toThrow(BadRequestError);
        expect(() => collectionMutations.removeMedia(params)).toThrow(BadRequestError);

        expect(collectionReads.getItems(7)).toHaveLength(2);
    });

    it("rejects manager updates and deletes for private collections before writing", () => {
        const actor = toActor({ id: 20, role: RoleType.MANAGER });
        dbContext.db.update(schema.collections).set({ privacy: PrivacyType.PRIVATE }).where(eq(schema.collections.id, 7)).run();

        expect(() => collectionMutations.update({
            actor,
            collectionId: 7,
            title: "Changed",
            ordered: false,
            privacy: PrivacyType.PRIVATE,
            items: [{ mediaType: MediaType.MOVIES, mediaId: 1 }],
        })).toThrow(BadRequestError);
        expect(() => collectionMutations.remove(7, actor)).toThrow(BadRequestError);

        expect(collectionReads.getById(7)).toMatchObject({ title: "Favorites", itemsCount: 2 });
    });

    it("allows admin updates and deletes for private collections", () => {
        const actor = toActor({ id: 30, role: RoleType.ADMIN });
        dbContext.db.update(schema.collections).set({ privacy: PrivacyType.PRIVATE }).where(eq(schema.collections.id, 7)).run();

        collectionMutations.update({
            actor,
            collectionId: 7,
            title: "Moderated",
            ordered: false,
            privacy: PrivacyType.PRIVATE,
            items: [{ mediaType: MediaType.MOVIES, mediaId: 1 }],
        });
        expect(collectionReads.getById(7)).toMatchObject({ title: "Moderated", itemsCount: 1 });

        collectionMutations.remove(7, actor);
        expect(collectionReads.getById(7)).toBeUndefined();
    });

    it("does not alter likes when the interaction policy denies access", () => {
        const actor = toActor({ id: 20, role: RoleType.USER });
        dbContext.db.update(schema.collections).set({ privacy: PrivacyType.PRIVATE }).where(eq(schema.collections.id, 7)).run();

        expect(() => collectionMutations.toggleLike(7, actor)).toThrow(ProfileAccessDeniedError);

        expect(collectionReads.getById(7)!.likeCount).toBe(0);
        expect(dbContext.db.select().from(schema.collectionLikes).all()).toEqual([]);
    });

    it("does not copy collection data when the interaction policy denies access", () => {
        const actor = toActor({ id: 20, role: RoleType.USER });
        dbContext.db.update(schema.collections).set({ privacy: PrivacyType.PRIVATE }).where(eq(schema.collections.id, 7)).run();

        expect(() => collectionMutations.copy(7, actor)).toThrow(ProfileAccessDeniedError);

        expect(dbContext.db.select().from(schema.collections).all()).toHaveLength(1);
        expect(collectionReads.getById(7)!.copiedCount).toBe(0);
    });
});
