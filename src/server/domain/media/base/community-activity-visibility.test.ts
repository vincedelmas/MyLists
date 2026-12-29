import {beforeEach, describe, expect, it, vi} from "bun:test";
import {anime, animeList, followers, user, userMediaSettings} from "@/server/database/schema";
import {MediaType, PrivacyType, RoleType, SocialState, Status} from "@/shared/utils/enums";
import {toActor} from "@/server/authorization";
import {getActiveTestDb, setupTestDb} from "@/server/database/test-db";
import {createTvReads} from "@/server/domain/media/tv/tv.reads";
import {animeServerDefinition} from "@/server/media-definitions/tv.definition";


vi.mock("@/server/database/db", () => ({ getDb: () => getActiveTestDb() }));


describe("media community activity visibility", () => {
    const testDb = setupTestDb();

    beforeEach(() => {
        const timestamp = "2026-01-01 00:00:00";
        testDb.db.insert(user).values([
            {
                id: 1,
                name: "viewer",
                emailVerified: true,
                createdAt: timestamp,
                updatedAt: timestamp,
                privacy: PrivacyType.PUBLIC,
                email: "viewer@example.com",
            },
            {
                id: 2,
                name: "public-user",
                emailVerified: true,
                createdAt: timestamp,
                updatedAt: timestamp,
                privacy: PrivacyType.PUBLIC,
                email: "public@example.com",
            },
            {
                id: 3,
                name: "restricted-user",
                emailVerified: true,
                createdAt: timestamp,
                updatedAt: timestamp,
                privacy: PrivacyType.RESTRICTED,
                email: "restricted@example.com",
            },
            {
                id: 4,
                name: "accepted-private-user",
                emailVerified: true,
                createdAt: timestamp,
                updatedAt: timestamp,
                privacy: PrivacyType.PRIVATE,
                email: "accepted-private@example.com",
            },
            {
                id: 5,
                name: "requested-private-user",
                emailVerified: true,
                createdAt: timestamp,
                updatedAt: timestamp,
                privacy: PrivacyType.PRIVATE,
                email: "requested-private@example.com",
            },
        ]).run();
        testDb.db.insert(followers).values([
            {
                followerId: 1,
                followedId: 4,
                status: SocialState.ACCEPTED,
            },
            {
                followerId: 1,
                followedId: 5,
                status: SocialState.REQUESTED,
            },
        ]).run();
        testDb.db.insert(userMediaSettings).values([2, 3, 4, 5].map((userId) => ({
            userId,
            active: true,
            mediaType: MediaType.ANIME,
        }))).run();
        testDb.db.insert(anime).values({
            id: 100,
            apiId: 100,
            duration: 24,
            totalSeasons: 1,
            totalEpisodes: 12,
            name: "Community anime",
            imageCover: "anime.jpg",
        }).run();
        testDb.db.insert(animeList).values([2, 3, 4, 5].map((userId, index) => ({
            userId,
            mediaId: 100,
            id: userId,
            rating: 6 + index,
            currentSeason: 1,
            currentEpisode: 12,
            status: Status.COMPLETED,
        }))).run();
    });

    it.each([
        ["anonymous", toActor(), [2], 6],
        ["accepted follower", toActor({ id: 1, role: RoleType.USER }), [2, 3, 4], 7],
        ["manager follower", toActor({ id: 1, role: RoleType.MANAGER }), [2, 3, 4], 7],
        ["unrelated manager", toActor({ id: 99, role: RoleType.MANAGER }), [2, 3], 6.5],
        ["private owner", toActor({ id: 4, role: RoleType.USER }), [2, 3, 4], 7],
        ["admin", toActor({ id: 99, role: RoleType.ADMIN }), [2, 3, 4, 5], 7.5],
    ])("filters rows and aggregates for an %s actor", (_label, actor, expectedIds, expectedAverage) => {
        const reads = createTvReads(animeServerDefinition);
        const result = reads.getMediaCommunityActivity(actor, 100, { perPage: 20 });

        expect(result.items.map(({ id }) => id)).toEqual(expectedIds);
        expect(result.total).toBe(expectedIds.length);
        expect(result.stats.total).toBe(expectedIds.length);
        expect(result.stats.averageRating).toBe(expectedAverage);
    });

    it("searches usernames before pagination and filters aggregates", () => {
        const reads = createTvReads(animeServerDefinition);
        const result = reads.getMediaCommunityActivity(toActor({ id: 1, role: RoleType.USER }), 100, {
            search: "USER",
            page: 2,
            perPage: 1,
        });

        expect(result.items).toHaveLength(1);
        expect(result.items[0].name.toLowerCase()).toContain("user");
        expect(result.total).toBe(3);
        expect(result.pages).toBe(3);
        expect(result.stats.averageRating).toBe(7);

        const match = reads.getMediaCommunityActivity(toActor(), 100, { search: "PUBLIC" });
        expect(match.items.map(({ id }) => id)).toEqual([2]);
        expect(match.total).toBe(1);
        expect(match.stats.total).toBe(1);
        expect(match.stats.averageRating).toBe(6);
    });

    it("keeps private activity hidden when searching for its username", () => {
        const reads = createTvReads(animeServerDefinition);
        const result = reads.getMediaCommunityActivity(toActor({ id: 1, role: RoleType.USER }), 100, {
            search: "requested-private",
        });

        expect(result.items).toEqual([]);
        expect(result.total).toBe(0);
        expect(result.pages).toBe(0);
        expect(result.stats.total).toBe(0);
        expect(result.stats.averageRating).toBeNull();
    });
});
