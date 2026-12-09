import {alias} from "drizzle-orm/sqlite-core";
import {SocialState} from "@/lib/utils/enums";
import {and, asc, eq, sql} from "drizzle-orm";
import {followers, user} from "@/lib/server/database/schema";
import {getDbClient} from "@/lib/server/database/async-storage";


const querySocialUsers = (
    direction: "followers" | "follows",
    currentUserId: number | undefined,
    userId: number,
    limit: number,
    offset: number,
) => {
    const currentUserFollows = alias(followers, "currentUserFollows");
    const joinColumn = direction === "followers" ? followers.followerId : followers.followedId;
    const filterColumn = direction === "followers" ? followers.followedId : followers.followerId;

    return getDbClient()
        .select({
            id: user.id,
            image: user.image,
            username: user.name,
            privacy: user.privacy,
            myFollowStatus: sql<SocialState | null>`
                CASE
                    WHEN ${currentUserFollows.followerId} IS NOT NULL THEN ${currentUserFollows.status}
                    ELSE NULL
                END
            `,
        })
        .from(followers)
        .innerJoin(user, eq(joinColumn, user.id))
        .leftJoin(currentUserFollows, and(
            eq(currentUserFollows.followedId, user.id),
            eq(currentUserFollows.followerId, currentUserId ?? -1),
        ))
        .where(and(eq(filterColumn, userId), eq(followers.status, SocialState.ACCEPTED)))
        .orderBy(asc(user.name))
        .limit(limit)
        .offset(offset);
};


export class SocialRepository {
    static follow(followerId: number, followedId: number, status: SocialState) {
        getDbClient()
            .insert(followers)
            .values({ followerId, followedId, status })
            .onConflictDoNothing()
            .run();
    }

    static unfollow(followerId: number, followedId: number) {
        getDbClient()
            .delete(followers)
            .where(and(eq(followers.followerId, followerId), eq(followers.followedId, followedId)))
            .run();
    }

    static acceptFollowRequest(followerId: number, followedId: number) {
        return getDbClient()
            .update(followers)
            .set({ status: SocialState.ACCEPTED })
            .where(and(
                eq(followers.followerId, followerId),
                eq(followers.followedId, followedId),
                eq(followers.status, SocialState.REQUESTED),
            )).returning({ id: followers.followerId })
            .all();
    }

    static declineFollowRequest(followerId: number, followedId: number) {
        return getDbClient()
            .delete(followers)
            .where(and(
                eq(followers.followerId, followerId),
                eq(followers.followedId, followedId),
                eq(followers.status, SocialState.REQUESTED),
            )).returning({ id: followers.followerId })
            .all();
    }

    static async getUserFollowers(currentUserId: number | undefined, userId: number, limit = 8, offset = 0) {
        return { followers: await querySocialUsers("followers", currentUserId, userId, limit, offset) };
    }

    static async getUserFollows(currentUserId: number | undefined, userId: number, limit = 8, offset = 0) {
        return { follows: await querySocialUsers("follows", currentUserId, userId, limit, offset) };
    }

    static async getFollowCount(userId: number) {
        const followsCount = getDbClient()
            .select({ value: sql<number>`count()` })
            .from(followers)
            .where(and(eq(followers.followerId, userId), eq(followers.status, SocialState.ACCEPTED)))
            .get()?.value ?? 0;
        const followersCount = getDbClient()
            .select({ value: sql<number>`count()` })
            .from(followers)
            .where(and(eq(followers.followedId, userId), eq(followers.status, SocialState.ACCEPTED)))
            .get()?.value ?? 0;

        return { followersCount, followsCount };
    }

    static getFollowingStatus(userId: number, followedId: number) {
        return getDbClient()
            .select()
            .from(followers)
            .where(and(eq(followers.followerId, userId), eq(followers.followedId, followedId)))
            .get();
    }
}
