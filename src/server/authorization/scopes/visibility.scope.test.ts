import {collections, followers, user, userMediaSettings, userMediaUpdate} from "@/server/database/schema";
import {toActor} from "@/server/authorization/utils";
import {beforeEach, describe, expect, it, vi} from "bun:test";
import {MediaType, PrivacyType, RoleType, SocialState, UpdateType} from "@/shared/utils/enums";
import {getActiveTestDb, setupTestDb} from "@/server/database/test-db";
import {profileCollectionVisibilityCondition} from "@/server/authorization/scopes/collection.scope";
import {profileVisibilityCondition} from "@/server/authorization/scopes/profile.scope";
import * as updateHistoryReads from "@/server/domain/tracking/update-history.reads";


vi.mock("@/server/database/db", () => ({ getDb: () => getActiveTestDb() }));


describe("authorization visibility scopes", () => {
    const testDb = setupTestDb();

    beforeEach(() => {
        const timestamp = "2026-01-01 00:00:00";
        testDb.db.insert(user).values([
            {
                id: 1,
                name: "visitor",
                emailVerified: true,
                createdAt: timestamp,
                updatedAt: timestamp,
                privacy: PrivacyType.PUBLIC,
                email: "visitor@example.com",
            },
            {
                id: 2,
                name: "public-user",
                emailVerified: true,
                createdAt: timestamp,
                updatedAt: timestamp,
                email: "public@example.com",
                privacy: PrivacyType.PUBLIC,
            },
            {
                id: 3,
                emailVerified: true,
                createdAt: timestamp,
                updatedAt: timestamp,
                name: "restricted-user",
                email: "restricted@example.com",
                privacy: PrivacyType.RESTRICTED,
            },
            {
                id: 4,
                emailVerified: true,
                createdAt: timestamp,
                updatedAt: timestamp,
                privacy: PrivacyType.PRIVATE,
                name: "followed-private-user",
                email: "followed-private@example.com",
            },
            {
                id: 5,
                emailVerified: true,
                createdAt: timestamp,
                updatedAt: timestamp,
                privacy: PrivacyType.PRIVATE,
                name: "requested-private-user",
                email: "requested-private@example.com",
            },
        ]).run();
        testDb.db
            .insert(followers)
            .values([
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
        testDb.db
            .insert(collections)
            .values([
                {
                    ownerId: 2,
                    title: "Public",
                    privacy: PrivacyType.PUBLIC,
                },
                {
                    ownerId: 2,
                    title: "Restricted",
                    privacy: PrivacyType.RESTRICTED,
                },
                {
                    ownerId: 2,
                    title: "Private",
                    privacy: PrivacyType.PRIVATE,
                },
            ]).run();
    });

    it.each([
        ["anonymous", toActor(), [1, 2]],
        ["regular accepted follower", toActor({ id: 1, role: RoleType.USER }), [1, 2, 3, 4]],
        ["manager accepted follower", toActor({ id: 1, role: RoleType.MANAGER }), [1, 2, 3, 4]],
        ["unrelated manager", toActor({ id: 99, role: RoleType.MANAGER }), [1, 2, 3]],
        ["private profile owner", toActor({ id: 4, role: RoleType.USER }), [1, 2, 3, 4]],
        ["admin", toActor({ id: 99, role: RoleType.ADMIN }), [1, 2, 3, 4, 5]],
    ])("filters visible profiles for %s", (_label, actor, expectedIds) => {
        const rows = testDb.db
            .select({ id: user.id })
            .from(user)
            .where(profileVisibilityCondition(actor))
            .orderBy(user.id)
            .all();

        expect(rows.map(({ id }) => id)).toEqual(expectedIds);
    });

    it("lets admins see private authors in another user's follows feed", () => {
        testDb.db.insert(followers).values([
            { followerId: 1, followedId: 2, status: SocialState.ACCEPTED },
            { followerId: 1, followedId: 3, status: SocialState.ACCEPTED },
        ]).run();
        testDb.db.insert(userMediaSettings).values([2, 3, 4, 5].map((userId) => ({
            userId,
            active: true,
            mediaType: MediaType.MOVIES,
        }))).run();
        testDb.db.insert(userMediaUpdate).values([2, 3, 4, 5].map((userId) => ({
            userId,
            mediaId: userId,
            id: userId,
            mediaName: `Media ${userId}`,
            mediaType: MediaType.MOVIES,
            updateType: UpdateType.STATUS,
            timestamp: `2026-01-0${userId} 00:00:00`,
        }))).run();

        const ownerRows = updateHistoryReads.getFollowsUpdates(
            1,
            toActor({ id: 1, role: RoleType.USER }),
        );
        const unrelatedViewerRows = updateHistoryReads.getFollowsUpdates(
            1,
            toActor({ id: 2, role: RoleType.USER }),
        );
        const adminRows = updateHistoryReads.getFollowsUpdates(
            1,
            toActor({ id: 99, role: RoleType.ADMIN }),
        );

        expect(ownerRows.map(({ userId }) => userId)).toEqual([4, 3, 2]);
        expect(unrelatedViewerRows.map(({ userId }) => userId)).toEqual([3, 2]);
        expect(adminRows.map(({ userId }) => userId)).toEqual([4, 3, 2]);
    });

    it.each([
        ["anonymous", toActor(), [1, 2]],
        ["regular viewer", toActor({ id: 1, role: RoleType.USER }), [1, 2]],
        ["manager", toActor({ id: 1, role: RoleType.MANAGER }), [1, 2]],
        ["owner", toActor({ id: 2, role: RoleType.USER }), [1, 2, 3]],
        ["admin", toActor({ id: 1, role: RoleType.ADMIN }), [1, 2, 3]],
    ])("filters profile collections for %s", (_label, actor, expectedIds) => {
        const condition = profileCollectionVisibilityCondition(actor, 2);

        const rows = condition
            ? testDb.db.select({ id: collections.id }).from(collections).where(condition).orderBy(collections.id).all()
            : testDb.db.select({ id: collections.id }).from(collections).orderBy(collections.id).all();

        expect(rows.map(({ id }) => id)).toEqual(expectedIds);
    });
});
