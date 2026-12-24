import {DenialReason, MediaType} from "@/shared/utils/enums";
import {toActor} from "@/server/authorization";
import {mediaTypeMediaIdSchema, mediaTypeSchema, usernameParamSchema} from "@/shared/schemas/common.schema";
import {continueSearchSchema, listsSearchSchema, mediaListSchema} from "@/shared/schemas/media-lists.schema";
import {mediaFilterAutocompleteSchema, mediaFilterSearchSchema} from "@/shared/schemas/media-filters.schema";
import {MediaListDataByType} from "@/server/domain/media/media-list.types";
import {getActiveMediaSettings, getActiveMediaTypes} from "@/shared/utils/media/list-activation";
import {resolveDynamicListAccess} from "@/server/domain/dynamic-lists/dynamic-list-access";
import {getDynamicListSummaries, searchDynamicListFilters} from "@/server/domain/dynamic-lists/dynamic-lists.queries";
import {dynamicListsRepository} from "@/server/domain/dynamic-lists/dynamic-lists.repository";
import {getContinueItems} from "@/server/domain/continue/continue.repository";
import {profileAccessErrorMap} from "@/shared/schemas/rpc-errors.schema";
import {
    activeMediaListAuthMiddleware,
    activeMediaListPreviewMiddleware,
    applySharedLinkHeaders,
    authedProcedure,
    mediaPublicProcedure,
    profileAuthMiddleware,
    profilePreviewMiddleware,
} from "@/server/rpc/procedures";


export const listsRouter = {
    getHeader: mediaPublicProcedure
        .input(mediaTypeSchema.extend(usernameParamSchema.shape))
        .use(activeMediaListPreviewMiddleware)
        .handler(async ({ input: { mediaType }, context: { container, currentUser, targetUser } }) => {
            if (currentUser && currentUser.id !== targetUser.id) {
                await container.services.profile.incrementMediaTypeView(container.cacheManager, currentUser.id, targetUser.id, mediaType);
            }

            return { timeSpent: targetUser.userMediaSettings.find((s) => s.mediaType === mediaType)?.timeSpent ?? 0 };
        }),

    getMediaList: mediaPublicProcedure
        .input(mediaListSchema.extend(usernameParamSchema.shape))
        .use(activeMediaListAuthMiddleware)
        .handler(async ({ input: { mediaType, args }, context: { container, currentUser, user } }) => {
            const mediaService = container.registries.mediaService.get(mediaType);
            const results = await mediaService.getMediaList(currentUser?.id, user.id, args) as MediaListDataByType[typeof mediaType];

            return {
                results,
                mediaType,
                userData: { id: user.id },
            };
        }),

    getFilters: mediaPublicProcedure
        .input(mediaTypeSchema.extend(usernameParamSchema.shape))
        .use(activeMediaListAuthMiddleware)
        .handler(({ input: { mediaType }, context: { container, user } }) => {
            return container.registries.mediaService.get(mediaType).getListFilters(user.id);
        }),

    searchFilters: mediaPublicProcedure
        .input(mediaFilterAutocompleteSchema.extend(usernameParamSchema.shape))
        .use(activeMediaListAuthMiddleware)
        .handler(({ input: { mediaType, query, field }, context: { container, user } }) => {
            return container.registries.mediaService.get(mediaType).getSearchListFilters(user.id, query, field);
        }),

    searchScopedFilters: mediaPublicProcedure
        .errors(profileAccessErrorMap)
        .input(mediaFilterSearchSchema)
        .handler(async ({ input: { mediaType, field, query, source }, context: { container, currentUser, mcpAccess, resHeaders }, errors }) => {
            if (source.type === "shared") {
                applySharedLinkHeaders(resHeaders);
                return container.services.sharedLinks.searchSharedListFilters({ token: source.token, mediaType, field, query });
            }

            if (source.type === "dynamicList") {
                const { ownerId, view } = await resolveDynamicListAccess(source.listId, currentUser, mcpAccess);
                return searchDynamicListFilters(ownerId, view.spec, { mediaType, field, query });
            }

            if (source.type === "collection") {
                return container.services.collections.searchCollectionFilters(
                    { collectionId: source.collectionId, library: source.library, mediaType, field, query },
                    toActor(currentUser),
                );
            }

            const targetUser = await container.services.account.getUserByUsername(source.username);
            if (!targetUser) throw errors.NOT_FOUND();

            const decision = await container.services.authorization.decideProfile(toActor(currentUser), targetUser);
            if (!decision.allowed) {
                throw errors.PROFILE_ACCESS_DENIED({
                    data: {
                        visibility: decision.reason === DenialReason.PROFILE_RESTRICTED ? "restricted" : "private",
                    },
                });
            }

            return container.services.activity.searchMonthlyActivityFilters(
                targetUser.id,
                { mediaType, field, query, year: source.year, month: source.month, view: source.view, hiddenOnly: source.hiddenOnly },
                currentUser?.id === targetUser.id,
            );
        }),

    getViews: mediaPublicProcedure
        .input(listsSearchSchema.extend(usernameParamSchema.shape))
        .use(profilePreviewMiddleware)
        .handler(async ({ input: { search, mediaType, pinnedOnly, dynamicPage = 1 }, context: { container, targetUser, currentUser, mcpAccess }, errors }) => {
            if (mcpAccess) {
                throw errors.BAD_REQUEST({ message: "Lists are only available on the web app." });
            }

            const query = search?.trim().toLocaleLowerCase() ?? "";
            const activeSettings = getActiveMediaSettings(targetUser.userMediaSettings);
            const decision = await container.services.authorization.decideProfile(toActor(currentUser), targetUser);

            const perPage = 8;
            const views = decision.allowed
                ? dynamicListsRepository
                    .getAll(targetUser.id)
                    .filter(view => (!pinnedOnly || view.profilePosition !== null) && view.spec.title.toLocaleLowerCase().includes(query))
                : [];

            const summaries = mediaType
                ? getDynamicListSummaries(targetUser.id, views, { includeCovers: views.length <= perPage })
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
                : getDynamicListSummaries(targetUser.id, pageViews);

            return {
                page,
                total,
                pages,
                perPage,
                canReadTracking: decision.allowed,
                isOwner: currentUser?.id === targetUser.id,
                activeMediaTypes: activeSettings.map(({ mediaType }) => mediaType),
                views: pageViews.map(view => ({ ...view, preview: pageSummaries.get(view.id)! })),
                presets: decision.allowed
                    ? activeSettings.map(({ mediaType, totalEntries }) => ({ mediaType, totalEntries }))
                    : [],
            };
        }),

    getCollections: mediaPublicProcedure
        .input(listsSearchSchema.extend(usernameParamSchema.shape))
        .use(profilePreviewMiddleware)
        .handler(async ({ input: { page, perPage, search, mediaType, pinnedOnly }, context: { container, targetUser, currentUser, mcpAccess }, errors }) => {
            if (mcpAccess) {
                throw errors.BAD_REQUEST({ message: "Collections are only available on the web app." });
            }

            const actor = toActor(currentUser);
            const decision = await container.services.authorization.decideProfile(actor, targetUser);

            return container.services.collections.getPaginatedUserCollections(
                targetUser.id,
                { page, perPage, search, mediaType, pinnedOnly },
                actor,
                !decision.allowed,
            );
        }),

    getContinue: mediaPublicProcedure
        .input(continueSearchSchema.extend(usernameParamSchema.shape))
        .use(profileAuthMiddleware)
        .handler(async ({ input: { username: _username, ...data }, context: { user } }) => {
            const mediaTypes = getActiveMediaTypes(user.userMediaSettings).filter(mt => mt !== MediaType.MOVIES);

            return {
                mediaTypes,
                ...await getContinueItems({ userId: user.id, mediaTypes, data }),
            };
        }),

    continueMedia: authedProcedure
        .input(mediaTypeMediaIdSchema.extend({ mediaType: mediaTypeMediaIdSchema.shape.mediaType.exclude(["MOVIES"]) }))
        .handler(async ({ input, context: { container, currentUser } }) => {
            const result = container.services.mediaTracking.continueUserMedia({ ...input, userId: currentUser.id });

            const unlockedAchievements = result.completed || result.item !== null
                ? await container.services.achievements.evaluateEvent(currentUser.id, {
                    mediaId: input.mediaId,
                    type: "media-continued",
                    mediaType: input.mediaType,
                    completed: result.completed,
                })
                : [];

            return { ...result, unlockedAchievements };
        }),
};
