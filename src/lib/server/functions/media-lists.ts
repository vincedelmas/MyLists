import {notFound} from "@tanstack/react-router";
import {DenialReason} from "@/lib/utils/enums";
import {toActor} from "@/lib/server/authorization";
import {createServerFn} from "@tanstack/react-start";
import {getContainer} from "@/lib/server/core/container";
import {UnauthorizedError} from "@/lib/utils/error-classes";
import {mediaTypeSchema} from "@/lib/schemas/common.schema";
import {mediaListSchema} from "@/lib/schemas/media-lists.schema";
import {MediaListDataByType} from "@/lib/server/domain/media/media-list.types";
import {applySharedResponseHeaders} from "@/lib/server/domain/shared-links/shared-response-headers";
import {resolveDynamicListAccess} from "@/lib/server/domain/dynamic-lists/dynamic-list-access";
import {optionalMediaAuthMiddleware} from "@/lib/server/middlewares/media-authentication";
import {searchDynamicListFilters} from "@/lib/server/domain/dynamic-lists/dynamic-lists.queries";
import {mediaFilterAutocompleteSchema, mediaFilterSearchSchema} from "@/lib/schemas/media-filters.schema";
import {activeMediaListAuthorizationMiddleware, activeMediaListPreviewMiddleware} from "@/lib/server/middlewares/authorization";


export const getUserListHeaderSF = createServerFn({ method: "GET" })
    .middleware([activeMediaListPreviewMiddleware])
    .validator(mediaTypeSchema)
    .handler(async ({ data: { mediaType }, context: { currentUser, targetUser } }) => {
        const container = await getContainer();
        const profileService = container.services.profile;

        if (currentUser && currentUser.id !== targetUser.id) {
            await profileService.incrementMediaTypeView(container.cacheManager, currentUser.id, targetUser.id, mediaType);
        }

        return { timeSpent: targetUser.userMediaSettings.find((s) => s.mediaType === mediaType)?.timeSpent ?? 0 };
    });


export const getMediaListSF = createServerFn({ method: "GET" })
    .middleware([activeMediaListAuthorizationMiddleware])
    .validator(mediaListSchema)
    .handler(async ({ data, context: { currentUser, user } }) => {
        const { mediaType, args } = data;
        const container = await getContainer();

        const targetUserId = user.id;
        const currentUserId = currentUser?.id ? currentUser.id : undefined;

        const mediaService = container.registries.mediaService.get(mediaType);
        const results = await mediaService.getMediaList(currentUserId, targetUserId, args) as MediaListDataByType[typeof mediaType];

        return {
            results,
            mediaType,
            userData: { id: user.id },
        };
    });


export const getMediaListFilters = createServerFn({ method: "GET" })
    .middleware([activeMediaListAuthorizationMiddleware])
    .validator(mediaTypeSchema)
    .handler(async ({ data: { mediaType }, context: { user } }) => {
        const container = await getContainer();
        const mediaService = container.registries.mediaService.get(mediaType);
        return mediaService.getListFilters(user.id);
    });


export const getMediaListSearchFilters = createServerFn({ method: "GET" })
    .middleware([activeMediaListAuthorizationMiddleware])
    .validator(mediaFilterAutocompleteSchema)
    .handler(async ({ data: { mediaType, query, field }, context: { user } }) => {
        const container = await getContainer();
        const mediaService = container.registries.mediaService.get(mediaType);
        return mediaService.getSearchListFilters(user.id, query, field);
    });


export const getScopedMediaFilterSearch = createServerFn({ method: "GET" })
    .middleware([optionalMediaAuthMiddleware])
    .validator(mediaFilterSearchSchema)
    .handler(async ({ data: { mediaType, field, query, source }, context: { currentUser } }) => {
        if (source.type === "shared") {
            applySharedResponseHeaders();
            const container = await getContainer();
            return container.services.sharedLinks.searchSharedListFilters({ token: source.token, mediaType, field, query });
        }

        if (source.type === "dynamicList") {
            const { ownerId, view } = await resolveDynamicListAccess(source.listId, currentUser);
            return searchDynamicListFilters(ownerId, view.spec, { mediaType, field, query });
        }

        const container = await getContainer();

        if (source.type === "collection") {
            return container.services.collections.searchCollectionFilters(
                { collectionId: source.collectionId, library: source.library, mediaType, field, query },
                toActor(currentUser),
            );
        }

        const targetUser = await container.services.account.getUserByUsername(source.username);
        if (!targetUser) throw notFound();

        const decision = await container.services.authorization.decideProfile(toActor(currentUser), targetUser);
        if (!decision.allowed) {
            throw new UnauthorizedError(decision.reason === DenialReason.PROFILE_RESTRICTED ? "restricted" : "private");
        }

        return container.services.activity.searchMonthlyActivityFilters(
            targetUser.id,
            { mediaType, field, query, year: source.year, month: source.month, view: source.view, hiddenOnly: source.hiddenOnly },
            currentUser?.id === targetUser.id,
        );
    });
