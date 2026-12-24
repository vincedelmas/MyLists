import {notFound} from "@tanstack/react-router";
import {createServerFn} from "@tanstack/react-start";
import {getContainer} from "@/server/core/container";
import {FormattedError} from "@/shared/utils/error-classes";
import {PrivacyType, SocialState} from "@/shared/utils/enums";
import {requiredAuthMiddleware} from "@/server/middlewares/authentication";
import {strictIdSchema} from "@/shared/schemas/common.schema";
import {respondToFollowRequestSchema} from "@/shared/schemas/social.schema";


export const postFollow = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(strictIdSchema)
    .handler(async ({ data: { id: targetUserId }, context: { currentUser } }) => {
        const container = await getContainer();
        const socialService = container.services.social;
        const accountService = container.services.account;

        if (currentUser.id === targetUserId) {
            throw new FormattedError("You cannot follow yourself ;)");
        }

        const targetUser = await accountService.getUserById(targetUserId);
        if (!targetUser) throw notFound();

        const status = socialService.follow(currentUser.id, targetUserId, targetUser.privacy === PrivacyType.PRIVATE);
        const unlockedAchievements = status === SocialState.ACCEPTED
            ? await container.services.achievements.evaluateTriggers(currentUser.id, "follow")
            : [];

        return { status, unlockedAchievements };
    });


export const postUnfollow = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(strictIdSchema)
    .handler(async ({ data: { id: targetUserId }, context: { currentUser } }) => {
        const container = await getContainer();
        const socialService = container.services.social;

        if (currentUser.id === targetUserId) {
            throw new FormattedError("You cannot unfollow yourself ;)");
        }

        socialService.unfollow(currentUser.id, targetUserId);
    });


export const postRespondToFollowRequest = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(respondToFollowRequestSchema)
    .handler(async ({ data: { followerId, action }, context: { currentUser } }) => {
        const container = await getContainer();
        const socialService = container.services.social;

        if (currentUser.id === followerId) {
            throw new FormattedError("You cannot do that ;)");
        }

        if (action === "accept") {
            socialService.acceptFollowRequest(followerId, currentUser.id);
            await container.services.achievements.evaluateTriggers(followerId, "follow");
        }
        else {
            socialService.declineFollowRequest(followerId, currentUser.id);
        }
    });


export const postRemoveFollower = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(strictIdSchema)
    .handler(async ({ data: { id: followerId }, context: { currentUser } }) => {
        const container = await getContainer();
        const socialService = container.services.social;

        if (currentUser.id === followerId) {
            throw new FormattedError("You cannot do that ;)");
        }

        socialService.removeFollower(followerId, currentUser.id);
    });
