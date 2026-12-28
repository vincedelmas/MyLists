import {toActor} from "@/server/authorization";
import {authedProcedure} from "@/server/rpc/procedures";
import {strictIdSchema} from "@/shared/schemas/common.schema";
import {PrivacyType, SocialState} from "@/shared/utils/enums";
import * as accountReads from "@/server/domain/account/account.reads";
import {getActiveMediaTypes} from "@/shared/utils/media/list-activation";
import * as socialMutations from "@/server/domain/social/social.mutations";
import * as notificationReads from "@/server/domain/notifications/notifications.reads";
import * as achievementService from "@/server/domain/achievements/achievements.service";
import * as tasteSimilarityService from "@/server/domain/social/taste-similarity.service";
import * as notificationMutations from "@/server/domain/notifications/notifications.mutations";
import {notificationSchema, respondToFollowRequestSchema, tasteMatchesSearchSchema} from "@/shared/schemas/social.schema";


export const socialRouter = {
    follow: authedProcedure
        .input(strictIdSchema)
        .handler(async ({ input: { id: targetUserId }, context: { currentUser }, errors }) => {
            if (currentUser.id === targetUserId) {
                throw errors.BAD_REQUEST({ message: "You cannot follow yourself ;)" });
            }

            const targetUser = accountReads.findById(targetUserId);
            if (!targetUser) throw errors.NOT_FOUND();

            const status = socialMutations.follow(currentUser.id, targetUserId, targetUser.privacy === PrivacyType.PRIVATE);
            const unlockedAchievements = status === SocialState.ACCEPTED
                ? await achievementService.evaluateTriggers(currentUser.id, "follow")
                : [];

            return { status, unlockedAchievements };
        }),

    unfollow: authedProcedure
        .input(strictIdSchema)
        .handler(({ input: { id: targetUserId }, context: { currentUser }, errors }) => {
            if (currentUser.id === targetUserId) {
                throw errors.BAD_REQUEST({ message: "You cannot unfollow yourself ;)" });
            }

            socialMutations.unfollow(currentUser.id, targetUserId);
        }),

    respondToFollowRequest: authedProcedure
        .input(respondToFollowRequestSchema)
        .handler(async ({ input: { followerId, action }, context: { currentUser }, errors }) => {
            if (currentUser.id === followerId) {
                throw errors.BAD_REQUEST({ message: "You cannot do that ;)" });
            }

            if (action === "accept") {
                socialMutations.acceptFollowRequest(followerId, currentUser.id);
                await achievementService.evaluateTriggers(followerId, "follow");
            }
            else {
                socialMutations.declineFollowRequest(followerId, currentUser.id);
            }
        }),

    removeFollower: authedProcedure
        .input(strictIdSchema)
        .handler(({ input: { id: followerId }, context: { currentUser }, errors }) => {
            if (currentUser.id === followerId) {
                throw errors.BAD_REQUEST({ message: "You cannot do that ;)" });
            }

            socialMutations.removeFollower(followerId, currentUser.id);
        }),

    getTasteMatches: authedProcedure
        .input(tasteMatchesSearchSchema)
        .handler(({ input, context: { currentUser } }) => {
            const settings = accountReads.getMinimalUserSettings(currentUser.id);
            const actor = toActor(currentUser);
            const activeMediaTypes = getActiveMediaTypes(settings);

            if (actor.kind === "anonymous") {
                throw new Error("Authenticated taste-match request resolved without an actor.");
            }

            return tasteSimilarityService.getTasteMatches(actor, input, activeMediaTypes);
        }),

    getNotifications: authedProcedure
        .input(notificationSchema)
        .handler(({ input: { type }, context: { currentUser } }) => {
            return notificationReads.getLast(currentUser.id, type);
        }),

    getNotificationsCount: authedProcedure.handler(({ context: { currentUser } }) => {
        return notificationReads.countUnread(currentUser.id);
    }),

    markNotificationsRead: authedProcedure
        .input(notificationSchema)
        .handler(({ input: { type }, context: { currentUser } }) => {
            return notificationMutations.markAllAsRead(currentUser.id, type);
        }),

    deleteSocialNotification: authedProcedure
        .input(strictIdSchema)
        .handler(({ input: { id }, context: { currentUser } }) => {
            return notificationMutations.deleteSocial(currentUser.id, id);
        }),
};
