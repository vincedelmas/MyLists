import {createServerFn} from "@tanstack/react-start";
import {getContainer} from "@/lib/server/core/container";
import {requiredAuthMiddleware} from "@/lib/server/middlewares/authentication";
import {resolveDynamicListAccess} from "@/lib/server/domain/dynamic-lists/dynamic-list-access";
import {dynamicListsRepository} from "@/lib/server/domain/dynamic-lists/dynamic-lists.repository";
import {optionalMediaAuthMiddleware, requiredMediaReadMiddleware, requiredMediaWriteMiddleware} from "@/lib/server/middlewares/media-authentication";
import {
    getDynamicListEditorFilterOptions,
    getDynamicListFilterOptions,
    getDynamicListResults,
    getDynamicListSummary,
} from "@/lib/server/domain/dynamic-lists/dynamic-lists.queries";
import {strictIdSchema} from "@/lib/schemas/common.schema";
import {
    dynamicListDetailsSchema,
    dynamicListPreviewSchema,
    dynamicListSpecSchema,
    dynamicListUpdateSchema,
} from "@/lib/schemas/dynamic-lists.schema";


export const getDynamicLists = createServerFn({ method: "GET" })
    .middleware([requiredMediaReadMiddleware])
    .handler(({ context: { currentUser } }) => {
        return dynamicListsRepository.getAll(currentUser.id);
    });


export const getDynamicListEditor = createServerFn({ method: "GET" })
    .middleware([requiredAuthMiddleware])
    .validator(strictIdSchema)
    .handler(({ data: { id }, context: { currentUser } }) => {
        return dynamicListsRepository.get(currentUser.id, id);
    });


export const getDynamicListEditorFilters = createServerFn({ method: "GET" })
    .middleware([requiredMediaReadMiddleware])
    .validator(dynamicListSpecSchema.pick({ mediaTypes: true }))
    .handler(({ data: { mediaTypes }, context: { currentUser } }) => {
        return getDynamicListEditorFilterOptions(currentUser.id, mediaTypes);
    });


export const getDynamicList = createServerFn({ method: "GET" })
    .middleware([optionalMediaAuthMiddleware])
    .validator(dynamicListDetailsSchema)
    .handler(async ({ data: { id, page, filters }, context: { currentUser } }) => {
        const { isOwner, ownerId, viewerId, owner, activeMediaTypes, view } = await resolveDynamicListAccess(id, currentUser);

        return {
            view,
            owner,
            isOwner,
            activeMediaTypes,
            results: getDynamicListResults(ownerId, view.spec, { page, filters, viewerId }),
        };
    });


export const getDynamicListFilters = createServerFn({ method: "GET" })
    .middleware([optionalMediaAuthMiddleware])
    .validator(strictIdSchema)
    .handler(async ({ data: { id }, context: { currentUser } }) => {
        const { ownerId, view } = await resolveDynamicListAccess(id, currentUser);
        return getDynamicListFilterOptions(ownerId, view.spec);
    });


export const previewDynamicList = createServerFn({ method: "GET" })
    .middleware([requiredMediaReadMiddleware])
    .validator(dynamicListPreviewSchema)
    .handler(({ data: { spec, page }, context: { currentUser } }) => {
        return getDynamicListResults(currentUser.id, spec, { page });
    });


export const previewDynamicListSummary = createServerFn({ method: "GET" })
    .middleware([requiredAuthMiddleware])
    .validator(dynamicListSpecSchema)
    .handler(({ data, context: { currentUser } }) => {
        return getDynamicListSummary(currentUser.id, data);
    });


export const postCreateDynamicList = createServerFn({ method: "POST" })
    .middleware([requiredMediaWriteMiddleware])
    .validator(dynamicListSpecSchema)
    .handler(async ({ data, context: { currentUser } }) => {
        const created = dynamicListsRepository.create(currentUser.id, data);

        const container = await getContainer();
        const unlockedAchievements = await container.services.achievements.evaluateTriggers(currentUser.id, "dynamic-list");

        return { ...created, unlockedAchievements };
    });


export const postUpdateDynamicList = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(dynamicListUpdateSchema)
    .handler(({ data: { id, spec }, context: { currentUser } }) => {
        return dynamicListsRepository.update(currentUser.id, id, spec);
    });


export const postDeleteDynamicList = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(strictIdSchema)
    .handler(({ data: { id }, context: { currentUser } }) => {
        return dynamicListsRepository.delete(currentUser.id, id);
    });
