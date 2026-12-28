import {toActor} from "@/server/authorization";
import {PrivacyType, SocialState} from "@/shared/utils/enums";
import {strictIdSchema} from "@/shared/schemas/common.schema";
import {getActiveMediaTypes} from "@/shared/utils/media/list-activation";
import {notificationSchema, respondToFollowRequestSchema, tasteMatchesSearchSchema} from "@/shared/schemas/social.schema";
import {authedProcedure} from "@/server/rpc/procedures";
import * as notificationReads from "@/server/domain/notifications/notifications.reads";
import * as notificationMutations from "@/server/domain/notifications/notifications.mutations";


export const socialRouter = {
    follow: authedProcedure
        .input(strictIdSchema)
        .handler(async ({ input: { id: targetUserId }, context: { container, currentUser }, errors }) => {
            if (currentUser.id === targetUserId) {
                throw errors.BAD_REQUEST({ message: "You cannot follow yourself ;)" });
            }

            const targetUser = await container.services.account.getUserById(targetUserId);
            if (!targetUser) throw errors.NOT_FOUND();

            const status = container.services.social.follow(currentUser.id, targetUserId, targetUser.privacy === PrivacyType.PRIVATE);
            const unlockedAchievements = status === SocialState.ACCEPTED
                ? await container.services.achievements.evaluateTriggers(currentUser.id, "follow")
                : [];

            return { status, unlockedAchievements };
        }),

    unfollow: authedProcedure
        .input(strictIdSchema)
        .handler(({ input: { id: targetUserId }, context: { container, currentUser }, errors }) => {
            if (currentUser.id === targetUserId) {
                throw errors.BAD_REQUEST({ message: "You cannot unfollow yourself ;)" });
            }

            container.services.social.unfollow(currentUser.id, targetUserId);
        }),

    respondToFollowRequest: authedProcedure
        .input(respondToFollowRequestSchema)
        .handler(async ({ input: { followerId, action }, context: { container, currentUser }, errors }) => {
            if (currentUser.id === followerId) {
                throw errors.BAD_REQUEST({ message: "You cannot do that ;)" });
            }

            if (action === "accept") {
                container.services.social.acceptFollowRequest(followerId, currentUser.id);
                await container.services.achievements.evaluateTriggers(followerId, "follow");
            }
            else {
                container.services.social.declineFollowRequest(followerId, currentUser.id);
            }
        }),

    removeFollower: authedProcedure
        .input(strictIdSchema)
        .handler(({ input: { id: followerId }, context: { container, currentUser }, errors }) => {
            if (currentUser.id === followerId) {
                throw errors.BAD_REQUEST({ message: "You cannot do that ;)" });
            }

            container.services.social.removeFollower(followerId, currentUser.id);
        }),

    getTasteMatches: authedProcedure
        .input(tasteMatchesSearchSchema)
        .handler(async ({ input, context: { container, currentUser } }) => {
            const settings = await container.services.account.getMinimalUserSettings(currentUser.id);
            const actor = toActor(currentUser);
            const activeMediaTypes = getActiveMediaTypes(settings);

            if (actor.kind === "anonymous") {
                throw new Error("Authenticated taste-match request resolved without an actor.");
            }

            return container.services.tasteSimilarity.getTasteMatches(actor, input, activeMediaTypes);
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
