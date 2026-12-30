import {and, eq} from "drizzle-orm";
import {followers} from "@/server/database/schema";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {SocialNotifType, SocialState} from "@/shared/utils/enums";
import {getDbClient, withTransaction} from "@/server/database/async-storage";
import * as notificationMutations from "@/server/domain/notifications/notifications.mutations";


const deleteFollowRow = (followerId: number, followedId: number) => {
    getDbClient()
        .delete(followers)
        .where(and(eq(followers.followerId, followerId), eq(followers.followedId, followedId)))
        .run();
};


const respondToFollowRequest = (followerId: number, followedId: number, accept: boolean) => {
    return withTransaction(() => {
        const db = getDbClient();

        const condition = and(
            eq(followers.followerId, followerId),
            eq(followers.followedId, followedId),
            eq(followers.status, SocialState.REQUESTED),
        );

        const result = accept ?
            db.update(followers)
                .set({ status: SocialState.ACCEPTED })
                .where(condition)
                .returning({ id: followers.followerId })
                .all()
            :
            db.delete(followers)
                .where(condition)
                .returning({ id: followers.followerId })
                .all();

        if (result.length === 0) {
            throw rpcErrors.BAD_REQUEST({ message: "This follow request was canceled." });
        }

        notificationMutations.deleteSocialBetweenUsers(followedId, followerId, [SocialNotifType.FOLLOW_REQUESTED]);
        notificationMutations.createSocial({
            userId: followerId,
            actorId: followedId,
            type: accept ? SocialNotifType.FOLLOW_ACCEPTED : SocialNotifType.FOLLOW_DECLINED,
        });
    });
};


export const follow = (followerId: number, followedId: number, isPrivate: boolean) => {
    return withTransaction(() => {
        const status = isPrivate ? SocialState.REQUESTED : SocialState.ACCEPTED;

        const inserted = getDbClient()
            .insert(followers)
            .values({ followerId, followedId, status })
            .onConflictDoNothing()
            .returning({ status: followers.status })
            .get();

        if (!inserted) {
            const existing = getDbClient()
                .select({ status: followers.status })
                .from(followers)
                .where(and(eq(followers.followerId, followerId), eq(followers.followedId, followedId)))
                .get();

            return existing?.status ?? status;
        }

        notificationMutations.deleteSocialBetweenUsers(followerId, followedId, [SocialNotifType.FOLLOW_DECLINED]);
        notificationMutations.deleteSocialBetweenUsers(followedId, followerId, [
            SocialNotifType.NEW_FOLLOWER, SocialNotifType.FOLLOW_REQUESTED,
        ]);
        notificationMutations.createSocial({
            userId: followedId,
            actorId: followerId,
            type: isPrivate ? SocialNotifType.FOLLOW_REQUESTED : SocialNotifType.NEW_FOLLOWER,
        });

        return inserted.status;
    });
};


export const unfollow = (followerId: number, followedId: number) => {
    return withTransaction(() => {
        deleteFollowRow(followerId, followedId);

        notificationMutations.deleteSocialBetweenUsers(followedId, followerId, [
            SocialNotifType.NEW_FOLLOWER, SocialNotifType.FOLLOW_REQUESTED,
        ]);
        notificationMutations.deleteSocialBetweenUsers(followerId, followedId, [
            SocialNotifType.FOLLOW_ACCEPTED, SocialNotifType.FOLLOW_DECLINED,
        ]);
    });
};


export const acceptFollowRequest = (followerId: number, followedId: number) => {
    return respondToFollowRequest(followerId, followedId, true);
};


export const declineFollowRequest = (followerId: number, followedId: number) => {
    return respondToFollowRequest(followerId, followedId, false);
};


export const removeFollower = (followerId: number, followedId: number) => {
    return withTransaction(() => {
        deleteFollowRow(followerId, followedId);

        notificationMutations.deleteSocialBetweenUsers(followerId, followedId, [SocialNotifType.FOLLOW_ACCEPTED]);
        notificationMutations.deleteSocialBetweenUsers(followedId, followerId, [
            SocialNotifType.NEW_FOLLOWER, SocialNotifType.FOLLOW_REQUESTED,
        ]);
    });
};
