import {toActor} from "@/server/authorization";
import * as statsReads from "@/server/domain/stats/stats.reads";
import * as socialReads from "@/server/domain/social/social.reads";
import {profilePinSchema} from "@/shared/schemas/media-lists.schema";
import * as profileReads from "@/server/domain/profile/profile.reads";
import * as profilePinReads from "@/server/domain/profile/profile-pins.reads";
import * as profileMutations from "@/server/domain/profile/profile.mutations";
import * as accountMutations from "@/server/domain/account/account.mutations";
import {getPublishedMediaSettings} from "@/shared/utils/media/list-activation";
import * as collectionReads from "@/server/domain/collections/collections.reads";
import * as achievementReads from "@/server/domain/achievements/achievements.reads";
import * as updateHistoryReads from "@/server/domain/tracking/update-history.reads";
import * as dynamicListReads from "@/server/domain/dynamic-lists/dynamic-lists.reads";
import * as mediaOfYearReads from "@/server/domain/media-of-year/media-of-year.reads";
import * as profilePinMutations from "@/server/domain/profile/profile-pins.mutations";
import {simpleSearchSchema, usernameParamSchema} from "@/shared/schemas/common.schema";
import {authedProcedure, profileAuthMiddleware, profilePreviewMiddleware, publicAuthProcedure, publicProcedure} from "@/server/rpc/procedures";


const getPaginatedSocialList = (kind: "followers" | "follows", currentUserId: number | undefined, userId: number, requestedPage?: number) => {
    const counts = socialReads.getFollowCount(userId);
    const totalItems = kind === "followers" ? counts.followersCount : counts.followsCount;

    const perPage = 24;
    const totalPages = Math.ceil(totalItems / perPage);

    const page = Math.min(requestedPage ?? 1, Math.max(1, totalPages));
    const offset = (page - 1) * perPage;

    const users = kind === "followers"
        ? socialReads.getUserFollowers(currentUserId, userId, perPage, offset).followers
        : socialReads.getUserFollows(currentUserId, userId, perPage, offset).follows;

    return {
        users,
        pagination: { page, perPage, totalItems, totalPages },
    };
};


export const profileRouter = {
    getHeader: publicAuthProcedure
        .input(usernameParamSchema)
        .use(profilePreviewMiddleware)
        .handler(({ context: { currentUser, targetUser } }) => {
            const { followersCount, followsCount } = socialReads.getFollowCount(targetUser.id);
            const followStatus = currentUser && socialReads.getFollowingStatus(currentUser.id, targetUser.id);

            return {
                userData: {
                    id: targetUser.id,
                    name: targetUser.name,
                    image: targetUser.image,
                    privacy: targetUser.privacy,
                    createdAt: targetUser.createdAt,
                    backgroundImage: targetUser.backgroundImage,
                    userMediaSettings: getPublishedMediaSettings(targetUser.userMediaSettings)
                        .map(({ timeSpent, active, mediaType }) => ({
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

    getRandomPublic: publicProcedure.handler(() => {
        return profileReads.getRandomPublicProfile();
    }),

    get: publicAuthProcedure
        .input(usernameParamSchema)
        .use(profileAuthMiddleware)
        .handler(async ({ context: { currentUser, user } }) => {
            const targetUserId = user.id;

            if (currentUser && currentUser.id !== targetUserId) {
                await profileMutations.incrementProfileView(currentUser.id, targetUserId);
            }

            const showMediaOfYear = profileReads.getMediaOfYearVisibility(targetUserId);

            const { followsCount } = socialReads.getFollowCount(targetUserId);
            const userFollows = socialReads.getUserFollows(undefined, targetUserId);
            const followsUpdates = updateHistoryReads.getFollowsUpdates(targetUserId, toActor(currentUser));

            const showContinue = profileReads.getContinueVisibility(targetUserId);
            const highlightedMedia = profileReads.resolveHighlightedMedia(targetUserId);

            const pinnedAchievements = profileReads.getPinnedAchievements(targetUserId);
            const achievements = achievementReads.getProfileShowcase(targetUserId, pinnedAchievements);
            const mediaOfYear = showMediaOfYear ? mediaOfYearReads.getLatestYearForProfile(targetUserId) : null;

            return {
                achievements,
                followsCount,
                showContinue,
                showMediaOfYear,
                highlightedMedia,
                followsUpdates: followsUpdates.map(({ userId: _userId, ...update }) => update),
                userData: {
                    id: user.id,
                    ratingSystem: user.ratingSystem,
                },
                userFollows: {
                    follows: userFollows.follows.map(({ id, username, image }) => ({ id, username, image })),
                },
                mediaOfYear: mediaOfYear
                    ? {
                        year: mediaOfYear.year,
                        items: mediaOfYear.items.map(({ blurb: _blurb, position: _position, ...item }) => item),
                    }
                    : null,
            };
        }),

    getRecentFeed: publicAuthProcedure
        .input(usernameParamSchema)
        .use(profileAuthMiddleware)
        .handler(({ context: { user } }) => {
            return updateHistoryReads.getUserUpdates(user.id);
        }),

    getSummary: publicAuthProcedure
        .input(usernameParamSchema)
        .use(profileAuthMiddleware)
        .handler(({ context: { user } }) => {
            const mediaGlobalSummary = statsReads.userPreComputedStatsSummary(user.id);
            const perMediaSummary = statsReads.userPerMediaSummaryStats(user.id);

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

    getFollows: publicAuthProcedure
        .input(simpleSearchSchema.extend(usernameParamSchema.shape))
        .use(profileAuthMiddleware)
        .handler(({ input, context: { user, currentUser } }) => {
            return getPaginatedSocialList("follows", currentUser?.id, user.id, input.page);
        }),

    getFollowers: publicAuthProcedure
        .input(simpleSearchSchema.extend(usernameParamSchema.shape))
        .use(profileAuthMiddleware)
        .handler(({ input, context: { user, currentUser } }) => {
            return getPaginatedSocialList("followers", currentUser?.id, user.id, input.page);
        }),

    getAllUpdates: publicAuthProcedure
        .input(simpleSearchSchema.extend(usernameParamSchema.shape))
        .use(profileAuthMiddleware)
        .handler(({ input: { username: _username, ...filters }, context: { user } }) => {
            return updateHistoryReads.getUserUpdatesPaginated(filters, user.id);
        }),

    completeOnboarding: authedProcedure.handler(({ context: { currentUser } }) => {
        accountMutations.updateShowOnboarding(currentUser.id);
    }),

    getOwnPins: authedProcedure.handler(({ context: { currentUser } }) => {
        return profilePinReads.getOwn(currentUser.id);
    }),

    setPin: authedProcedure
        .input(profilePinSchema)
        .handler(({ input: { pinned, ...item }, context: { currentUser } }) => {
            profilePinMutations.set(currentUser.id, item, pinned);
        }),

    getPins: publicAuthProcedure
        .input(usernameParamSchema)
        .use(profileAuthMiddleware)
        .handler(({ context: { user, currentUser } }) => {
            const collections = collectionReads.getPinnedCollections(user.id, toActor(currentUser));

            const views = dynamicListReads.getPinned(user.id);
            const summaries = dynamicListReads.getSummaries(user.id, views, { includeCovers: false });

            const dynamic = views.map(view => ({
                id: view.id,
                title: view.spec.title,
                kind: "dynamic" as const,
                position: view.profilePosition!,
                total: summaries.get(view.id)!.total,
            }));

            return {
                items: [
                    ...dynamic,
                    ...collections.map(collection => ({
                        id: collection.id,
                        title: collection.title,
                        privacy: collection.privacy,
                        kind: "collection" as const,
                        itemsCount: collection.itemsCount,
                        position: collection.profilePosition!,
                    })),
                ]
                    .sort((a, b) => a.position - b.position)
                    .map(({ position: _position, ...item }) => item),
            };
        }),
};
