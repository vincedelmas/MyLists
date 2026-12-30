import {alias} from "drizzle-orm/sqlite-core";
import {and, asc, eq, sql} from "drizzle-orm";
import {SocialState} from "@/shared/utils/enums";
import {followers, user} from "@/server/database/schema";
import {getDbClient} from "@/server/database/async-storage";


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
        .offset(offset)
        .all();
};


export const getUserFollowers = (currentUserId: number | undefined, userId: number, limit = 8, offset = 0) => {
    return { followers: querySocialUsers("followers", currentUserId, userId, limit, offset) };
};


export const getUserFollows = (currentUserId: number | undefined, userId: number, limit = 8, offset = 0) => {
    return { follows: querySocialUsers("follows", currentUserId, userId, limit, offset) };
};


export const getFollowCount = (userId: number) => {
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
};


export const getFollowingStatus = (userId: number, followedId: number) => {
    if (userId === followedId) return undefined;

    return getDbClient()
        .select()
        .from(followers)
        .where(and(eq(followers.followerId, userId), eq(followers.followedId, followedId)))
        .get();
};
