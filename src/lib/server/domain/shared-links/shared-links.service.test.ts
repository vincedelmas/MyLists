import Database from "bun:sqlite";
import {and, eq} from "drizzle-orm";
import type {SQLiteBunDatabase} from "drizzle-orm/bun-sqlite";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {MediaType, PrivacyType} from "@/lib/utils/enums";
import * as schema from "@/lib/server/database/schema";
import {setupMediaModule} from "@/lib/server/core/container/media.module";
import type {DynamicListSpec} from "@/lib/schemas/dynamic-lists.schema";
import {createDrizzleClient, migrateDatabase} from "@/lib/server/database/sqlite";
import {CollectionsRepository} from "@/lib/server/domain/collections/collections.repository";
import {dynamicListsRepository} from "@/lib/server/domain/dynamic-lists/dynamic-lists.repository";
import {SharedLinksService} from "@/lib/server/domain/shared-links/shared-links.service";


const dbContext = vi.hoisted(() => ({ db: undefined as unknown as SQLiteBunDatabase }));
vi.mock("@/lib/server/database/db", () => ({ get db() { return dbContext.db; } }));
vi.mock("@/env/client", () => ({ clientEnv: { VITE_BASE_URL: "https://mylists.example.invalid" } }));
vi.mock("@/env/server", () => ({ serverEnv: { UPLOADS_DIR_NAME: "static" } }));


const dynamicSpec: DynamicListSpec = {
    version: 2,
    display: "grid",
    mediaTypes: "all",
    title: "Favorite Movies",
    filters: { favorite: true },
    sort: { field: "addedAt", direction: "desc" },
};


describe("shared links service & persistence", () => {
    let sqlite: Database;
    let service: SharedLinksService;

    const findToken = (token: string) => dbContext.db.select().from(schema.sharedLinks).where(eq(schema.sharedLinks.token, token)).get();

    beforeEach(() => {
        sqlite = new Database(":memory:");
        dbContext.db = createDrizzleClient(sqlite);
        migrateDatabase(dbContext.db, { migrationsFolder: "./drizzle" });
        sqlite.run("PRAGMA foreign_keys = ON");

        dbContext.db.insert(schema.user).values([
            {
                id: 1,
                name: "alice",
                email: "alice@example.invalid",
                emailVerified: true,
                privacy: PrivacyType.PRIVATE,
                createdAt: "2026-01-01",
                updatedAt: "2026-01-01",
            },
            {
                id: 2,
                name: "bob",
                email: "bob@example.invalid",
                emailVerified: true,
                privacy: PrivacyType.RESTRICTED,
                createdAt: "2026-01-01",
                updatedAt: "2026-01-01",
            },
        ]).run();

        dbContext.db.insert(schema.userMediaSettings).values([
            { id: 1, userId: 1, mediaType: MediaType.MOVIES, active: true, timeSpent: 120 },
            { id: 2, userId: 1, mediaType: MediaType.BOOKS, active: false, timeSpent: 0 },
            { id: 3, userId: 1, mediaType: MediaType.GAMES, active: true, timeSpent: 300 },
        ]).run();

        const mediaModule = setupMediaModule();
        service = new SharedLinksService(CollectionsRepository, mediaModule.registries.mediaService);
    });

    afterEach(() => sqlite.close());

    it("creates idempotently, revokes, re-enables with a new token, and enforces ownership", () => {
        const view = dynamicListsRepository.create(1, dynamicSpec);
        const collectionId = CollectionsRepository.createCollection({
            ownerId: 1,
            ordered: false,
            title: "Secret Picks",
            privacy: PrivacyType.PRIVATE,
        });

        const first = service.enableLink(1, { targetKind: "tracking", mediaType: MediaType.MOVIES });
        const second = service.enableLink(1, { targetKind: "tracking", mediaType: MediaType.MOVIES });
        expect(second.id).toBe(first.id);
        expect(second.token).toBe(first.token);

        const dynamicLink = service.enableLink(1, { targetKind: "dynamic", dynamicListId: view.id });
        const collectionLink = service.enableLink(1, { targetKind: "collection", collectionId });

        expect(service.getOwnLinks(1)).toHaveLength(3);
        expect(service.getOwnLinks(2)).toEqual([]);

        // Bob cannot create or revoke Alice's resources/links
        expect(() => service.enableLink(2, { targetKind: "dynamic", dynamicListId: view.id })).toThrow("Dynamic list not found.");
        expect(() => service.enableLink(2, { targetKind: "collection", collectionId })).toThrow("Collection not found.");
        expect(() => service.revokeLink(2, first.id)).toThrow("Shared link not found.");

        // Alice cannot share an inactive media list
        expect(() => service.enableLink(1, { targetKind: "tracking", mediaType: MediaType.BOOKS }))
            .toThrow("Activate this media list before sharing it.");

        // Revoking and re-enabling invalidates the old token and issues a fresh one
        service.revokeLink(1, first.id);
        expect(findToken(first.token)).toBeUndefined();

        const recreated = service.enableLink(1, { targetKind: "tracking", mediaType: MediaType.MOVIES });
        expect(recreated.token).not.toBe(first.token);
        expect(findToken(recreated.token)?.id).toBe(recreated.id);

        service.revokeLink(1, dynamicLink.id);
        service.revokeLink(1, collectionLink.id);
        expect(service.getOwnLinks(1)).toHaveLength(1);
    });

    it("resolves private tracking, dynamic, and collection links and blocks cross-type or inactive access", async () => {
        const view = dynamicListsRepository.create(1, dynamicSpec);
        const collectionId = CollectionsRepository.createCollection({
            ownerId: 1,
            ordered: true,
            title: "Only Me Ranked",
            description: "Personal top picks",
            privacy: PrivacyType.PRIVATE,
        });
        const movie = dbContext.db.insert(schema.movies).values({
            apiId: 27205,
            duration: 148,
            name: "Inception",
            imageCover: "inception.jpg",
            releaseDate: "2010-07-16",
            lastApiUpdate: "2026-01-01",
        }).returning({ id: schema.movies.id }).get();
        CollectionsRepository.insertCollectionItem({
            collectionId,
            mediaId: movie.id,
            orderIndex: 1,
            annotation: "Great ending",
            mediaType: MediaType.MOVIES,
        });

        const trackingLink = service.enableLink(1, { targetKind: "tracking", mediaType: MediaType.GAMES });
        const dynamicLink = service.enableLink(1, { targetKind: "dynamic", dynamicListId: view.id });
        const collectionLink = service.enableLink(1, { targetKind: "collection", collectionId });

        const trackingRes = await service.getSharedList(trackingLink.token, {});
        expect(trackingRes.kind).toBe("tracking");
        if (trackingRes.kind === "tracking") {
            expect(trackingRes.owner.username).toBe("alice");
            expect(trackingRes.mediaType).toBe(MediaType.GAMES);
        }

        const dynamicRes = await service.getSharedList(dynamicLink.token, {});
        expect(dynamicRes.kind).toBe("dynamic");
        if (dynamicRes.kind === "dynamic") {
            expect(dynamicRes.view.spec.title).toBe("Favorite Movies");
            expect(dynamicRes.view).not.toHaveProperty("id");
            expect(dynamicRes.view).not.toHaveProperty("profilePosition");
        }

        const collectionRes = await service.getSharedList(collectionLink.token, {
            mediaFilters: { [MediaType.MOVIES]: { tags: ["private-tag"], tagsMatch: "all" } },
        });
        expect(collectionRes.kind).toBe("collection");
        if (collectionRes.kind === "collection") {
            expect(collectionRes.collection.title).toBe("Only Me Ranked");
            expect(collectionRes.collection).not.toHaveProperty("id");
            expect(collectionRes.collection).not.toHaveProperty("ownerPrivacy");
            expect(collectionRes.results.items).toHaveLength(1);
            expect(collectionRes.results.items[0]).not.toHaveProperty("collectionId");
            expect(collectionRes.results.items[0]).not.toHaveProperty("inUserList");
        }

        // Cross-media-type filter search probing with a Games token must fail with notFound
        await expect(service.searchSharedListFilters({
            token: trackingLink.token,
            mediaType: MediaType.MOVIES,
            field: "directors",
            query: "nolan",
        })).rejects.toMatchObject({ isNotFound: true });

        // Deactivating a previously shared tracking list immediately hides it (publication boundary)
        dbContext.db.update(schema.userMediaSettings)
            .set({ active: false })
            .where(and(eq(schema.userMediaSettings.userId, 1), eq(schema.userMediaSettings.mediaType, MediaType.GAMES)))
            .run();

        expect(service.getOwnLinks(1).find(link => link.id === trackingLink.id)?.isTargetActive).toBe(false);
        await expect(service.getSharedList(trackingLink.token, {})).rejects.toMatchObject({ isNotFound: true });
        await expect(service.getSharedListFilters(trackingLink.token)).rejects.toMatchObject({ isNotFound: true });

        // Unknown tokens return notFound
        await expect(service.getSharedList("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", {})).rejects.toMatchObject({ isNotFound: true });
    });

    it("cascades deletion when target collection, dynamic list, or user is deleted", () => {
        const view = dynamicListsRepository.create(1, dynamicSpec);
        const collectionId = CollectionsRepository.createCollection({
            ownerId: 1,
            ordered: false,
            title: "Temp Collection",
            privacy: PrivacyType.PRIVATE,
        });

        const trackingLink = service.enableLink(1, { targetKind: "tracking", mediaType: MediaType.MOVIES });
        const dynamicLink = service.enableLink(1, { targetKind: "dynamic", dynamicListId: view.id });
        const collectionLink = service.enableLink(1, { targetKind: "collection", collectionId });

        CollectionsRepository.deleteCollection(collectionId);
        expect(findToken(collectionLink.token)).toBeUndefined();

        dynamicListsRepository.delete(1, view.id);
        expect(findToken(dynamicLink.token)).toBeUndefined();

        expect(findToken(trackingLink.token)?.id).toBe(trackingLink.id);
        dbContext.db.delete(schema.user).where(eq(schema.user.id, 1)).run();
        expect(findToken(trackingLink.token)).toBeUndefined();
    });

    it("scopes active media types and redacts inactive list rules and tags on shared dynamic lists", async () => {
        const gameTag = dbContext.db.insert(schema.mediaTags).values({
            userId: 1,
            name: "Secret Backlog",
            mediaType: MediaType.GAMES,
        }).returning({ id: schema.mediaTags.id }).get();

        const movieTag = dbContext.db.insert(schema.mediaTags).values({
            userId: 1,
            name: "Sci-Fi Picks",
            mediaType: MediaType.MOVIES,
        }).returning({ id: schema.mediaTags.id }).get();

        const moviesOnlyView = dynamicListsRepository.create(1, {
            ...dynamicSpec,
            mediaTypes: [MediaType.MOVIES],
            filters: { mediaFilters: { [MediaType.MOVIES]: { tagRules: [{ tags: [movieTag.id] }] } } },
        });
        const mixedView = dynamicListsRepository.create(1, {
            ...dynamicSpec,
            mediaTypes: "all",
            filters: {
                mediaFilters: {
                    [MediaType.MOVIES]: { tagRules: [{ tags: [movieTag.id] }] },
                    [MediaType.GAMES]: { tagRules: [{ tags: [gameTag.id] }] },
                },
            },
        });

        const moviesOnlyLink = service.enableLink(1, { targetKind: "dynamic", dynamicListId: moviesOnlyView.id });
        const mixedLink = service.enableLink(1, { targetKind: "dynamic", dynamicListId: mixedView.id });

        // Movies-only dynamic list must not reveal that Games is also active on the private profile
        const moviesOnlyRes = await service.getSharedList(moviesOnlyLink.token, {});
        expect(moviesOnlyRes.kind).toBe("dynamic");
        if (moviesOnlyRes.kind === "dynamic") {
            expect(moviesOnlyRes.activeMediaTypes).toEqual([MediaType.MOVIES]);
        }

        // Probing a media type excluded from the dynamic list returns empty results
        const excludedSearch = await service.searchSharedListFilters({
            token: moviesOnlyLink.token,
            mediaType: MediaType.GAMES,
            field: "companies",
            query: "valve",
        });
        expect(excludedSearch).toEqual([]);

        // Deactivating Games must redact its rules and tag names from shared dynamic lists
        dbContext.db.update(schema.userMediaSettings)
            .set({ active: false })
            .where(and(eq(schema.userMediaSettings.userId, 1), eq(schema.userMediaSettings.mediaType, MediaType.GAMES)))
            .run();

        const mixedRes = await service.getSharedList(mixedLink.token, {});
        expect(mixedRes.kind).toBe("dynamic");
        if (mixedRes.kind === "dynamic") {
            expect(mixedRes.activeMediaTypes).toEqual([MediaType.MOVIES]);
            expect(mixedRes.view.spec.filters.mediaFilters?.[MediaType.GAMES]).toBeUndefined();
            expect(mixedRes.view.spec.filters.mediaFilters?.[MediaType.MOVIES]).toBeDefined();
            expect(mixedRes.view.tagNames[gameTag.id]).toBeUndefined();
            expect(mixedRes.view.tagNames[movieTag.id]).toBe("Sci-Fi Picks");
        }
    });
});
