import {toActor} from "@/server/authorization";
import {simpleSearchSchema, usernameParamSchema} from "@/shared/schemas/common.schema";
import {profilePinSchema} from "@/shared/schemas/media-lists.schema";
import {getActiveMediaTypes, getPublishedMediaSettings} from "@/shared/utils/media/list-activation";
import {profilePinsRepository} from "@/server/domain/profile/profile-pins.repository";
import {getDynamicListSummaries} from "@/server/domain/dynamic-lists/dynamic-lists.queries";
import {dynamicListsRepository} from "@/server/domain/dynamic-lists/dynamic-lists.repository";
import type {AppContainer} from "@/server/core/container";
import {
    authedProcedure,
    mediaPublicProcedure,
    profileAuthMiddleware,
    profilePreviewMiddleware,
    publicProcedure,
} from "@/server/rpc/procedures";


const getPaginatedSocialList = async (
    container: AppContainer,
    kind: "followers" | "follows",
    currentUserId: number | undefined,
    userId: number,
    requestedPage?: number,
) => {
    const socialService = container.services.social;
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


export const profileRouter = {
    getHeader: mediaPublicProcedure
        .input(usernameParamSchema)
        .use(profilePreviewMiddleware)
        .handler(async ({ context: { container, currentUser, targetUser } }) => {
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
                },
            };
        }),

    getRandomPublic: publicProcedure.handler(async ({ context: { container } }) => {
        return container.services.profile.getRandomPublicProfile();
    }),

    get: mediaPublicProcedure
        .input(usernameParamSchema)
        .use(profileAuthMiddleware)
        .handler(async ({ context: { container, currentUser, user } }) => {
            const targetUserId = user.id;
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
        }),

    getRecentFeed: mediaPublicProcedure
        .input(usernameParamSchema)
        .use(profileAuthMiddleware)
        .handler(({ context: { container, user } }) => {
            return container.services.updateHistory.getUserUpdates(user.id);
        }),

    getSummary: mediaPublicProcedure
        .input(usernameParamSchema)
        .use(profileAuthMiddleware)
        .handler(async ({ context: { container, user } }) => {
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
        }),

    getFollows: mediaPublicProcedure
        .input(simpleSearchSchema.extend(usernameParamSchema.shape))
        .use(profileAuthMiddleware)
        .handler(({ input, context: { container, user, currentUser } }) => {
            return getPaginatedSocialList(container, "follows", currentUser?.id, user.id, input.page);
        }),

    getFollowers: mediaPublicProcedure
        .input(simpleSearchSchema.extend(usernameParamSchema.shape))
        .use(profileAuthMiddleware)
        .handler(({ input, context: { container, user, currentUser } }) => {
            return getPaginatedSocialList(container, "followers", currentUser?.id, user.id, input.page);
        }),

    getAllUpdates: mediaPublicProcedure
        .input(simpleSearchSchema.extend(usernameParamSchema.shape))
        .use(profileAuthMiddleware)
        .handler(({ input: { username: _username, ...filters }, context: { container, user } }) => {
            return container.services.updateHistory.getUserUpdatesPaginated(filters, user.id);
        }),

    completeOnboarding: authedProcedure.handler(async ({ context: { container, currentUser } }) => {
        await container.services.account.updateShowOnboarding(currentUser.id);
    }),

    getOwnPins: authedProcedure.handler(({ context: { currentUser } }) => {
        return profilePinsRepository.getOwn(currentUser.id);
    }),

    setPin: authedProcedure
        .input(profilePinSchema)
        .handler(({ input: { pinned, ...item }, context: { currentUser } }) => {
            profilePinsRepository.set(currentUser.id, item, pinned);
        }),

    getPins: mediaPublicProcedure
        .input(usernameParamSchema)
        .use(profileAuthMiddleware)
        .handler(async ({ context: { container, user, currentUser, mcpAccess }, errors }) => {
            if (mcpAccess) {
                throw errors.BAD_REQUEST({ message: "Profile pins are available on the website." });
            }

            const collections = await container.services.collections.getUserCollections(user.id, toActor(currentUser), undefined, true);

            const views = dynamicListsRepository.getPinned(user.id);
            const summaries = getDynamicListSummaries(user.id, views, { includeCovers: false });

            const dynamic = views.map(view => ({
                view,
                kind: "dynamic" as const,
                position: view.profilePosition!,
                preview: { total: summaries.get(view.id)!.total },
            }));

            return {
                activeMediaTypes: getActiveMediaTypes(user.userMediaSettings),
                items: [...dynamic, ...collections.map(collection => ({
                    kind: "collection" as const,
                    position: collection.profilePosition!,
                    collection,
                }))].sort((a, b) => a.position - b.position),
            };
        }),
};
