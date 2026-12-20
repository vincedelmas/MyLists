import {toActor} from "@/lib/server/authorization";
import {createServerFn} from "@tanstack/react-start";
import {getContainer} from "@/lib/server/core/container";
import {simpleSearchUsernameSchema} from "@/lib/schemas/common.schema";
import {getPublishedMediaSettings} from "@/lib/utils/media/list-activation";
import {requiredAuthMiddleware} from "@/lib/server/middlewares/authentication";
import {contentAuthorizationMiddleware, publicPreviewMiddleware} from "@/lib/server/middlewares/authorization";


export const getUserProfileHeader = createServerFn({ method: "GET" })
    .middleware([publicPreviewMiddleware])
    .handler(async ({ context: { currentUser, targetUser } }) => {
        const container = await getContainer();
        const socialService = container.services.social;

        const { followersCount, followsCount } = await socialService.getFollowCount(targetUser.id);
        const followStatus = currentUser && await socialService.getFollowingStatus(currentUser.id, targetUser.id);

        return {
            userData: {
                id: targetUser.id,
                name: targetUser.name,
                image: targetUser.image,
                privacy: targetUser.privacy,
                createdAt: targetUser.createdAt,
                backgroundImage: targetUser.backgroundImage,
                userMediaSettings: getPublishedMediaSettings(targetUser.userMediaSettings).map(({ timeSpent, active, mediaType }) => ({
                    active,
                    mediaType,
                    timeSpent,
                })),
            },
            social: {
                followsCount,
                followStatus,
                followersCount,
                followId: targetUser.id,
            }
        };
    });


export const getRandomPublicProfile = createServerFn({ method: "GET" })
    .handler(async () => {
        const profileService = await getContainer().then((container) => container.services.profile);
        return profileService.getRandomPublicProfile();
    });


export const getUserProfile = createServerFn({ method: "GET" })
    .middleware([contentAuthorizationMiddleware])
    .handler(async ({ context: { currentUser, user } }) => {
        const targetUserId = user.id;
        const container = await getContainer();
        const socialService = container.services.social;
        const profileService = container.services.profile;
        const mediaOfYearService = container.services.mediaOfYear;
        const achievementsService = container.services.achievements;
        const updateHistoryService = container.services.updateHistory;

        if (currentUser && currentUser.id !== targetUserId) {
            await profileService.incrementProfileView(container.cacheManager, currentUser.id, targetUserId);
        }

        const showMediaOfYear = await profileService.getMediaOfYearVisibility(targetUserId);

        const [
            { followsCount }, userFollows, followsUpdates, highlightedMedia,
            showContinue, mediaOfYear, pinnedAchievements,
        ] = await Promise.all([
            socialService.getFollowCount(targetUserId),
            socialService.getUserFollows(undefined, targetUserId),
            updateHistoryService.getFollowsUpdates(targetUserId, toActor(currentUser)),
            profileService.resolveHighlightedMedia(targetUserId),
            profileService.getContinueVisibility(targetUserId),
            showMediaOfYear ? mediaOfYearService.getLatestYearForProfile(targetUserId) : Promise.resolve(null),
            profileService.getPinnedAchievements(targetUserId),
        ]);

        const achievements = achievementsService.getProfileShowcase(targetUserId, pinnedAchievements);

        return {
            userFollows,
            mediaOfYear,
            achievements,
            followsCount,
            showContinue,
            followsUpdates,
            showMediaOfYear,
            highlightedMedia,
            userData: {
                id: user.id,
                name: user.name,
                image: user.image,
                privacy: user.privacy,
                createdAt: user.createdAt,
                ratingSystem: user.ratingSystem,
                backgroundImage: user.backgroundImage,
            },
        };
    });


export const getUserRecentFeed = createServerFn({ method: "GET" })
    .middleware([contentAuthorizationMiddleware])
    .handler(async ({ context: { user } }) => {
        const container = await getContainer();
        return container.services.updateHistory.getUserUpdates(user.id);
    });


export const getUserProfileSummary = createServerFn({ method: "GET" })
    .middleware([contentAuthorizationMiddleware])
    .handler(async ({ context: { user } }) => {
        const container = await getContainer();
        const [mediaGlobalSummary, perMediaSummary] = await Promise.all([
            container.services.stats.userPreComputedStatsSummary(user.id),
            container.services.stats.userPerMediaSummaryStats(user.id),
        ]);

        return {
            perMediaSummary,
            mediaGlobalSummary,
            userMediaSettings: getPublishedMediaSettings(user.userMediaSettings)
                .map(({ active, mediaType, timeSpent }) => ({
                    active,
                    mediaType,
                    timeSpent,
                })),
        };
    });


const getPaginatedSocialList = async (
    kind: "followers" | "follows",
    currentUserId: number | undefined,
    userId: number,
    requestedPage?: number,
) => {
    const socialService = await getContainer().then((c) => c.services.social);
    const counts = await socialService.getFollowCount(userId);
    const totalItems = kind === "followers" ? counts.followersCount : counts.followsCount;

    const perPage = 24;
    const totalPages = Math.ceil(totalItems / perPage);
    const page = Math.min(requestedPage ?? 1, Math.max(1, totalPages));
    const offset = (page - 1) * perPage;

    const users = kind === "followers"
        ? (await socialService.getUserFollowers(currentUserId, userId, perPage, offset)).followers
        : (await socialService.getUserFollows(currentUserId, userId, perPage, offset)).follows;

    return {
        users,
        pagination: { page, perPage, totalItems, totalPages },
    };
};


export const getUsersFollows = createServerFn({ method: "GET" })
    .middleware([contentAuthorizationMiddleware])
    .validator(simpleSearchUsernameSchema)
    .handler(({ data, context: { user, currentUser } }) => {
        return getPaginatedSocialList("follows", currentUser?.id, user.id, data.page);
    });


export const getUsersFollowers = createServerFn({ method: "GET" })
    .middleware([contentAuthorizationMiddleware])
    .validator(simpleSearchUsernameSchema)
    .handler(({ data, context: { user, currentUser } }) => {
        return getPaginatedSocialList("followers", currentUser?.id, user.id, data.page);
    });


export const getAllUpdatesHistory = createServerFn({ method: "GET" })
    .middleware([contentAuthorizationMiddleware])
    .validator(simpleSearchUsernameSchema)
    .handler(async ({ data, context: { user } }) => {
        const updateHistoryService = await getContainer().then((c) => c.services.updateHistory);
        return updateHistoryService.getUserUpdatesPaginated(data, user.id);
    });


export const postUpdateShowOnboarding = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .handler(async ({ context: { currentUser } }) => {
        const container = await getContainer();
        const accountService = container.services.account;
        await accountService.updateShowOnboarding(currentUser.id);
    });
