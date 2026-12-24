import {strictIdSchema} from "@/shared/schemas/common.schema";
import {resolveDynamicListAccess} from "@/server/domain/dynamic-lists/dynamic-list-access";
import {dynamicListsRepository} from "@/server/domain/dynamic-lists/dynamic-lists.repository";
import {
    getDynamicListEditorFilterOptions,
    getDynamicListFilterOptions,
    getDynamicListResults,
    getDynamicListSummary,
} from "@/server/domain/dynamic-lists/dynamic-lists.queries";
import {
    dynamicListDetailsSchema,
    dynamicListPreviewSchema,
    dynamicListSpecSchema,
    dynamicListUpdateSchema,
} from "@/shared/schemas/dynamic-lists.schema";
import {profileAccessErrorMap} from "@/shared/schemas/rpc-errors.schema";
import {
    authedProcedure,
    mediaPublicProcedure,
    mediaReadProcedure,
    mediaWriteProcedure,
} from "@/server/rpc/procedures";


export const dynamicListsRouter = {
    getAll: mediaReadProcedure.handler(({ context: { currentUser } }) => {
        return dynamicListsRepository.getAll(currentUser.id);
    }),

    getEditor: authedProcedure
        .input(strictIdSchema)
        .handler(({ input: { id }, context: { currentUser } }) => {
            return dynamicListsRepository.get(currentUser.id, id);
        }),

    getEditorFilters: mediaReadProcedure
        .input(dynamicListSpecSchema.pick({ mediaTypes: true }))
        .handler(({ input: { mediaTypes }, context: { currentUser } }) => {
            return getDynamicListEditorFilterOptions(currentUser.id, mediaTypes);
        }),

    get: mediaPublicProcedure
        .errors(profileAccessErrorMap)
        .input(dynamicListDetailsSchema)
        .handler(async ({ input: { id, page, filters }, context: { currentUser, mcpAccess } }) => {
            const { isOwner, ownerId, viewerId, owner, activeMediaTypes, view } = await resolveDynamicListAccess(id, currentUser, mcpAccess);

            return {
                view,
                owner,
                isOwner,
                activeMediaTypes,
                results: getDynamicListResults(ownerId, view.spec, { page, filters, viewerId }),
            };
        }),

    getFilters: mediaPublicProcedure
        .errors(profileAccessErrorMap)
        .input(strictIdSchema)
        .handler(async ({ input: { id }, context: { currentUser, mcpAccess } }) => {
            const { ownerId, view } = await resolveDynamicListAccess(id, currentUser, mcpAccess);
            return getDynamicListFilterOptions(ownerId, view.spec);
        }),

    preview: mediaReadProcedure
        .input(dynamicListPreviewSchema)
        .handler(({ input: { spec, page }, context: { currentUser } }) => {
            return getDynamicListResults(currentUser.id, spec, { page });
        }),

    previewSummary: authedProcedure
        .input(dynamicListSpecSchema)
        .handler(({ input, context: { currentUser } }) => {
            return getDynamicListSummary(currentUser.id, input);
        }),

    create: mediaWriteProcedure
        .input(dynamicListSpecSchema)
        .handler(async ({ input, context: { container, currentUser } }) => {
            const created = dynamicListsRepository.create(currentUser.id, input);
            const unlockedAchievements = await container.services.achievements.evaluateTriggers(currentUser.id, "dynamic-list");

            return { ...created, unlockedAchievements };
        }),

    update: authedProcedure
        .input(dynamicListUpdateSchema)
        .handler(({ input: { id, spec }, context: { currentUser } }) => {
            return dynamicListsRepository.update(currentUser.id, id, spec);
        }),

    delete: authedProcedure
        .input(strictIdSchema)
        .handler(({ input: { id }, context: { currentUser } }) => {
            return dynamicListsRepository.delete(currentUser.id, id);
        }),
};
