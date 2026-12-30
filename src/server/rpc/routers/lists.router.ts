import * as z from "zod";
import {DenialReason, type MediaType} from "@/shared/utils/enums";
import {decideProfile, toActor} from "@/server/authorization";
import {CONTINUE_MEDIA_TYPES, supportsContinue} from "@/shared/media-definitions/definition.registry";
import {getMediaModule} from "@/server/domain/media/media.registries";
import * as accountReads from "@/server/domain/account/account.reads";
import * as continueReads from "@/server/domain/continue/continue.reads";
import {MediaListDataByType} from "@/server/domain/media/media-list.types";
import * as profileMutations from "@/server/domain/profile/profile.mutations";
import * as collectionReads from "@/server/domain/collections/collections.reads";
import * as sharedLinkReads from "@/server/domain/shared-links/shared-links.reads";
import * as dynamicListReads from "@/server/domain/dynamic-lists/dynamic-lists.reads";
import * as achievementService from "@/server/domain/achievements/achievements.service";
import * as monthlyActivityReads from "@/server/domain/tracking/monthly-activity.reads";
import * as mediaTrackingService from "@/server/domain/tracking/media-tracking.service";
import {resolveDynamicListAccess} from "@/server/domain/dynamic-lists/dynamic-list-access";
import {getActiveMediaSettings, getActiveMediaTypes} from "@/shared/utils/media/list-activation";
import {mediaTypeMediaIdSchema, mediaTypeSchema, usernameParamSchema} from "@/shared/schemas/common.schema";
import {mediaFilterAutocompleteSchema, mediaFilterSearchSchema} from "@/shared/schemas/media-filters.schema";
import {continueSearchSchema, listsSearchSchema, mediaListSchema} from "@/shared/schemas/media-lists.schema";
import {
    activeMediaListMiddleware,
    applySharedLinkHeaders,
    authedProcedure,
    mediaPublicProcedure,
    profileAuthMiddleware,
    profilePreviewMiddleware,
    publicAuthProcedure,
} from "@/server/rpc/procedures";


type MediaListOutput = {
    [T in MediaType]: {
        mediaType: T;
        userData: { id: number };
        results: MediaListDataByType[T];
    };
}[MediaType];


export const listsRouter = {
    getHeader: publicAuthProcedure
        .input(mediaTypeSchema.extend(usernameParamSchema.shape))
        .use(profilePreviewMiddleware)
        .use(activeMediaListMiddleware)
        .handler(async ({ input: { mediaType }, context: { currentUser, targetUser } }) => {
            if (currentUser && currentUser.id !== targetUser.id && decideProfile(toActor(currentUser), targetUser).allowed) {
                await profileMutations.incrementMediaTypeView(currentUser.id, targetUser.id, mediaType);
            }

            return { timeSpent: targetUser.userMediaSettings.find((s) => s.mediaType === mediaType)?.timeSpent ?? 0 };
        }),

    getMediaList: mediaPublicProcedure
        .input(mediaListSchema.extend(usernameParamSchema.shape))
        .use(profileAuthMiddleware)
        .use(activeMediaListMiddleware)
        .handler(({ input: { mediaType, args }, context: { currentUser, user } }) => {
            const results = getMediaModule(mediaType).reads.getMediaList(currentUser?.id, user.id, args);

            return {
                results,
                mediaType,
                userData: { id: user.id },
            } as MediaListOutput;
        }),

    getFilters: mediaPublicProcedure
        .input(mediaTypeSchema.extend(usernameParamSchema.shape))
        .use(profileAuthMiddleware)
        .use(activeMediaListMiddleware)
        .handler(({ input: { mediaType }, context: { user } }) => {
            return getMediaModule(mediaType).reads.getListFilters(user.id);
        }),

    searchFilters: mediaPublicProcedure
        .input(mediaFilterAutocompleteSchema.extend(usernameParamSchema.shape))
        .use(profileAuthMiddleware)
        .use(activeMediaListMiddleware)
        .handler(({ input: { mediaType, query, field }, context: { user } }) => {
            return getMediaModule(mediaType).reads.getSearchListFilters(user.id, query, field);
        }),

    searchScopedFilters: publicAuthProcedure
        .input(mediaFilterSearchSchema)
        .handler(({ input: { mediaType, field, query, source }, context: { currentUser, resHeaders }, errors }) => {
            if (source.type === "shared") {
                applySharedLinkHeaders(resHeaders);
                return sharedLinkReads.searchFilters({ token: source.token, mediaType, field, query });
            }

            if (source.type === "dynamicList") {
                const { ownerId, view } = resolveDynamicListAccess(source.listId, currentUser);
                return dynamicListReads.searchFilters(ownerId, view.spec, { mediaType, field, query });
            }

            if (source.type === "collection") {
                return collectionReads.searchFilters(
                    { collectionId: source.collectionId, library: source.library, mediaType, field, query },
                    toActor(currentUser),
                );
            }

            const targetUser = accountReads.findByUsername(source.username);
            if (!targetUser) throw errors.NOT_FOUND();

            const decision = decideProfile(toActor(currentUser), targetUser);
            if (!decision.allowed) {
                throw errors.PROFILE_ACCESS_DENIED({
                    data: {
                        visibility: decision.reason === DenialReason.PROFILE_RESTRICTED ? "restricted" : "private",
                    },
                });
            }

            return monthlyActivityReads.searchMonthlyActivityFilters(
                targetUser.id,
                { mediaType, field, query, year: source.year, month: source.month, view: source.view, hiddenOnly: source.hiddenOnly },
                currentUser?.id === targetUser.id,
            );
        }),

    getViews: publicAuthProcedure
        .input(listsSearchSchema.extend(usernameParamSchema.shape))
        .use(profilePreviewMiddleware)
        .handler(({ input: { search, mediaType, pinnedOnly, dynamicPage = 1 }, context: { targetUser, currentUser } }) => {
            const query = search?.trim().toLocaleLowerCase() ?? "";
            const activeSettings = getActiveMediaSettings(targetUser.userMediaSettings);
            const decision = decideProfile(toActor(currentUser), targetUser);

            const perPage = 8;
            const views = decision.allowed
                ? dynamicListReads
                    .getAll(targetUser.id)
                    .filter(view => (!pinnedOnly || view.profilePosition !== null) && view.spec.title.toLocaleLowerCase().includes(query))
                : [];

            const summaries = mediaType
                ? dynamicListReads.getSummaries(targetUser.id, views, { includeCovers: views.length <= perPage })
                : undefined;

            const matchingViews = mediaType
                ? views.filter(view => summaries!.get(view.id)!.mediaTypes.includes(mediaType))
                : views;

            const total = matchingViews.length;
            const pages = Math.ceil(total / perPage);
            const page = Math.max(1, Math.min(dynamicPage, pages));
            const pageViews = matchingViews.slice((page - 1) * perPage, page * perPage);

            const pageSummaries = summaries && views.length <= perPage
                ? summaries
                : dynamicListReads.getSummaries(targetUser.id, pageViews);

            const isOwner = currentUser?.id === targetUser.id;
            const activeMediaTypes = activeSettings.map(({ mediaType }) => mediaType);

            return {
                page,
                total,
                pages,
                perPage,
                isOwner,
                activeMediaTypes,
                canReadTracking: decision.allowed,
                views: pageViews.map(view => ({
                    ...view,
                    spec: isOwner ? view.spec : dynamicListReads.redactInactiveDynamicListSpec(view.spec, activeMediaTypes),
                    preview: pageSummaries.get(view.id)!,
                })),
                presets: decision.allowed
                    ? activeSettings.map(({ mediaType, totalEntries }) => ({ mediaType, totalEntries }))
                    : [],
            };
        }),

    getCollections: publicAuthProcedure
        .input(listsSearchSchema.extend(usernameParamSchema.shape))
        .use(profilePreviewMiddleware)
        .handler(({ input: { page, perPage, search, mediaType, pinnedOnly }, context: { targetUser, currentUser } }) => {
            const actor = toActor(currentUser);
            const decision = decideProfile(actor, targetUser);

            return collectionReads.getPaginatedUserCollections(
                targetUser.id,
                { page, perPage, search, mediaType, pinnedOnly },
                actor,
                !decision.allowed,
            );
        }),

    getContinue: publicAuthProcedure
        .input(continueSearchSchema.extend(usernameParamSchema.shape))
        .use(profileAuthMiddleware)
        .handler(({ input: { username: _username, ...data }, context: { user } }) => {
            const mediaTypes = getActiveMediaTypes(user.userMediaSettings).filter(supportsContinue);

            return {
                mediaTypes,
                ...continueReads.getItems({ userId: user.id, mediaTypes, data }),
            };
        }),

    continueMedia: authedProcedure
        .input(mediaTypeMediaIdSchema.extend({ mediaType: z.enum(CONTINUE_MEDIA_TYPES) }))
        .handler(async ({ input, context: { currentUser } }) => {
            const result = mediaTrackingService.continueUserMedia({ ...input, userId: currentUser.id });

            const unlockedAchievements = result.completed || result.item !== null
                ? await achievementService.evaluateEvent(currentUser.id, {
                    mediaId: input.mediaId,
                    type: "media-continued",
                    mediaType: input.mediaType,
                    completed: result.completed,
                })
                : [];

            return { ...result, unlockedAchievements };
        }),
};
