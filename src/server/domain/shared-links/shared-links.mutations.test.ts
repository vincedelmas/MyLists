import Database from "bun:sqlite";
import {and, eq} from "drizzle-orm";
import type {SQLiteBunDatabase} from "drizzle-orm/bun-sqlite";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {MediaType, PrivacyType, RoleType} from "@/shared/utils/enums";
import * as schema from "@/server/database/schema";
import {toActor} from "@/server/authorization";
import type {DynamicListSpec} from "@/shared/schemas/dynamic-lists.schema";
import {createDrizzleClient, migrateDatabase} from "@/server/database/sqlite";
import {RpcNotFoundError} from "@/shared/schemas/rpc-errors.schema";
import * as collectionMutations from "@/server/domain/collections/collections.mutations";
import * as dynamicListMutations from "@/server/domain/dynamic-lists/dynamic-lists.mutations";
import * as sharedLinkReads from "@/server/domain/shared-links/shared-links.reads";
import * as sharedLinkMutations from "@/server/domain/shared-links/shared-links.mutations";


const dbContext = vi.hoisted(() => ({ db: undefined as unknown as SQLiteBunDatabase }));
vi.mock("@/server/database/db", () => ({ get db() { return dbContext.db; } }));
vi.mock("@/server/env", () => ({ serverEnv: { VITE_BASE_URL: "https://mylists.example.invalid", UPLOADS_DIR_NAME: "static" } }));


const dynamicSpec: DynamicListSpec = {
    version: 2,
    display: "grid",
    mediaTypes: "all",
    title: "Favorite Movies",
    filters: { favorite: true },
    sort: { field: "addedAt", direction: "desc" },
};


describe("shared links reads & mutations", () => {
    let sqlite: Database;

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
    });

    afterEach(() => sqlite.close());

    it("creates idempotently, revokes, re-enables with a new token, and enforces ownership", () => {
        const view = dynamicListMutations.create(1, dynamicSpec);
        const collectionId = collectionMutations.create({
            ownerId: 1,
            ordered: false,
            title: "Secret Picks",
            privacy: PrivacyType.PRIVATE,
            items: [],
        });

        const first = sharedLinkMutations.enable(1, { targetKind: "tracking", mediaType: MediaType.MOVIES });
        const second = sharedLinkMutations.enable(1, { targetKind: "tracking", mediaType: MediaType.MOVIES });
        expect(second.id).toBe(first.id);
        expect(second.token).toBe(first.token);

        const dynamicLink = sharedLinkMutations.enable(1, { targetKind: "dynamic", dynamicListId: view.id });
        const collectionLink = sharedLinkMutations.enable(1, { targetKind: "collection", collectionId });

        expect(sharedLinkReads.getOwn(1)).toHaveLength(3);
        expect(sharedLinkReads.getOwn(2)).toEqual([]);

        // Bob cannot create or revoke Alice's resources/links
        expect(() => sharedLinkMutations.enable(2, { targetKind: "dynamic", dynamicListId: view.id })).toThrow("Dynamic list not found.");
        expect(() => sharedLinkMutations.enable(2, { targetKind: "collection", collectionId })).toThrow("Collection not found.");
        expect(() => sharedLinkMutations.revoke(2, first.id)).toThrow("Shared link not found.");

        // Alice cannot share an inactive media list
        expect(() => sharedLinkMutations.enable(1, { targetKind: "tracking", mediaType: MediaType.BOOKS }))
            .toThrow("Activate this media list before sharing it.");

        // Revoking and re-enabling invalidates the old token and issues a fresh one
        sharedLinkMutations.revoke(1, first.id);
        expect(findToken(first.token)).toBeUndefined();

        const recreated = sharedLinkMutations.enable(1, { targetKind: "tracking", mediaType: MediaType.MOVIES });
        expect(recreated.token).not.toBe(first.token);
        expect(findToken(recreated.token)?.id).toBe(recreated.id);

        sharedLinkMutations.revoke(1, dynamicLink.id);
        sharedLinkMutations.revoke(1, collectionLink.id);
        expect(sharedLinkReads.getOwn(1)).toHaveLength(1);
    });

    it("resolves private tracking, dynamic, and collection links and blocks cross-type or inactive access", async () => {
        const view = dynamicListMutations.create(1, dynamicSpec);
        const movie = dbContext.db.insert(schema.movies).values({
            apiId: 27205,
            duration: 148,
            name: "Inception",
            imageCover: "inception.jpg",
            releaseDate: "2010-07-16",
            lastApiUpdate: "2026-01-01",
        }).returning({ id: schema.movies.id }).get();
        const collectionId = collectionMutations.create({
            ownerId: 1,
            ordered: true,
            title: "Only Me Ranked",
            description: "Personal top picks",
            privacy: PrivacyType.PRIVATE,
            items: [{
                mediaId: movie.id,
                annotation: "Great ending",
                mediaType: MediaType.MOVIES,
            }],
        });

        const trackingLink = sharedLinkMutations.enable(1, { targetKind: "tracking", mediaType: MediaType.GAMES });
        const dynamicLink = sharedLinkMutations.enable(1, { targetKind: "dynamic", dynamicListId: view.id });
        const collectionLink = sharedLinkMutations.enable(1, { targetKind: "collection", collectionId });

        const trackingRes = await sharedLinkReads.getList(trackingLink.token, {});
        expect(trackingRes.kind).toBe("tracking");
        if (trackingRes.kind === "tracking") {
            expect(trackingRes.owner.username).toBe("alice");
            expect(trackingRes.mediaType).toBe(MediaType.GAMES);
        }

        const dynamicRes = await sharedLinkReads.getList(dynamicLink.token, {});
        expect(dynamicRes.kind).toBe("dynamic");
        if (dynamicRes.kind === "dynamic") {
            expect(dynamicRes.view.spec.title).toBe("Favorite Movies");
            expect(dynamicRes.view).not.toHaveProperty("id");
            expect(dynamicRes.view).not.toHaveProperty("profilePosition");
        }

        const collectionRes = await sharedLinkReads.getList(collectionLink.token, {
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
        await expect(sharedLinkReads.searchFilters({
            token: trackingLink.token,
            mediaType: MediaType.MOVIES,
            field: "directors",
            query: "nolan",
        })).rejects.toBeInstanceOf(RpcNotFoundError);

        // Deactivating a previously shared tracking list immediately hides it (publication boundary)
        dbContext.db.update(schema.userMediaSettings)
            .set({ active: false })
            .where(and(eq(schema.userMediaSettings.userId, 1), eq(schema.userMediaSettings.mediaType, MediaType.GAMES)))
            .run();

        expect(sharedLinkReads.getOwn(1).find(link => link.id === trackingLink.id)?.isTargetActive).toBe(false);
        await expect(sharedLinkReads.getList(trackingLink.token, {})).rejects.toBeInstanceOf(RpcNotFoundError);
        await expect(sharedLinkReads.getFilters(trackingLink.token)).rejects.toBeInstanceOf(RpcNotFoundError);

        // Unknown tokens return notFound
        await expect(sharedLinkReads.getList("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", {})).rejects.toBeInstanceOf(RpcNotFoundError);
    });

    it("cascades deletion when target collection, dynamic list, or user is deleted", () => {
        const view = dynamicListMutations.create(1, dynamicSpec);
        const collectionId = collectionMutations.create({
            ownerId: 1,
            ordered: false,
            title: "Temp Collection",
            privacy: PrivacyType.PRIVATE,
            items: [],
        });

        const trackingLink = sharedLinkMutations.enable(1, { targetKind: "tracking", mediaType: MediaType.MOVIES });
        const dynamicLink = sharedLinkMutations.enable(1, { targetKind: "dynamic", dynamicListId: view.id });
        const collectionLink = sharedLinkMutations.enable(1, { targetKind: "collection", collectionId });

        collectionMutations.remove(collectionId, toActor({ id: 1, role: RoleType.USER }));
        expect(findToken(collectionLink.token)).toBeUndefined();

        dynamicListMutations.remove(1, view.id);
        expect(findToken(dynamicLink.token)).toBeUndefined();

        expect(findToken(trackingLink.token)?.id).toBe(trackingLink.id);
        dbContext.db.delete(schema.user).where(eq(schema.user.id, 1)).run();
        expect(findToken(trackingLink.token)).toBeUndefined();
    });

    it("scopes active media types and redacts inactive list rules and tags on shared dynamic lists", async () => {
        dbContext.db.insert(schema.mediaTags).values([
            { userId: 1, name: "Secret Backlog", mediaType: MediaType.GAMES },
            { userId: 1, name: "Sci-Fi Picks", mediaType: MediaType.MOVIES },
        ]).run();

        const moviesOnlyView = dynamicListMutations.create(1, {
            ...dynamicSpec,
            mediaTypes: [MediaType.MOVIES],
            filters: { mediaFilters: { [MediaType.MOVIES]: { tags: ["Sci-Fi Picks"] } } },
        });
        const mixedView = dynamicListMutations.create(1, {
            ...dynamicSpec,
            mediaTypes: "all",
            filters: {
                mediaFilters: {
                    [MediaType.MOVIES]: { tags: ["Sci-Fi Picks"] },
                    [MediaType.GAMES]: { tags: ["Secret Backlog"] },
                },
            },
        });

        const moviesOnlyLink = sharedLinkMutations.enable(1, { targetKind: "dynamic", dynamicListId: moviesOnlyView.id });
        const mixedLink = sharedLinkMutations.enable(1, { targetKind: "dynamic", dynamicListId: mixedView.id });

        // Movies-only dynamic list must not reveal that Games is also active on the private profile
        const moviesOnlyRes = await sharedLinkReads.getList(moviesOnlyLink.token, {});
        expect(moviesOnlyRes.kind).toBe("dynamic");
        if (moviesOnlyRes.kind === "dynamic") {
            expect(moviesOnlyRes.activeMediaTypes).toEqual([MediaType.MOVIES]);
        }

        // Probing a media type excluded from the dynamic list returns empty results
        const excludedSearch = await sharedLinkReads.searchFilters({
            token: moviesOnlyLink.token,
            mediaType: MediaType.GAMES,
            field: "companies",
            query: "valve",
        });
        expect(excludedSearch).toEqual([]);

        // Deactivating Games must redact its rules and tags from shared dynamic lists
        dbContext.db.update(schema.userMediaSettings)
            .set({ active: false })
            .where(and(eq(schema.userMediaSettings.userId, 1), eq(schema.userMediaSettings.mediaType, MediaType.GAMES)))
            .run();

        const mixedRes = await sharedLinkReads.getList(mixedLink.token, {});
        expect(mixedRes.kind).toBe("dynamic");
        if (mixedRes.kind === "dynamic") {
            expect(mixedRes.activeMediaTypes).toEqual([MediaType.MOVIES]);
            expect(mixedRes.view.spec.filters.mediaFilters?.[MediaType.GAMES]).toBeUndefined();
            expect(mixedRes.view.spec.filters.mediaFilters?.[MediaType.MOVIES]).toEqual({ tags: ["Sci-Fi Picks"] });
        }
    });
});
