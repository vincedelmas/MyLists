import {strictIdSchema} from "@/shared/schemas/common.schema";
import * as dynamicListReads from "@/server/domain/dynamic-lists/dynamic-lists.reads";
import * as achievementService from "@/server/domain/achievements/achievements.service";
import {resolveDynamicListAccess} from "@/server/domain/dynamic-lists/dynamic-list-access";
import * as dynamicListMutations from "@/server/domain/dynamic-lists/dynamic-lists.mutations";
import {authedProcedure, mediaPublicProcedure, mediaReadProcedure, mediaWriteProcedure} from "@/server/rpc/procedures";
import {
    dynamicListDetailsSchema,
    dynamicListPreviewSchema,
    dynamicListSpecSchema,
    dynamicListUpdateSchema,
} from "@/shared/schemas/dynamic-lists.schema";


export const dynamicListsRouter = {
    getAll: mediaReadProcedure.handler(({ context: { currentUser } }) => {
        return dynamicListReads.getAll(currentUser.id);
    }),

    getEditor: authedProcedure
        .input(strictIdSchema)
        .handler(({ input: { id }, context: { currentUser } }) => {
            return dynamicListReads.get(currentUser.id, id);
        }),

    getEditorFilters: mediaReadProcedure
        .input(dynamicListSpecSchema.pick({ mediaTypes: true }))
        .handler(({ input: { mediaTypes }, context: { currentUser } }) => {
            return dynamicListReads.getEditorFilterOptions(currentUser.id, mediaTypes);
        }),

    get: mediaPublicProcedure
        .input(dynamicListDetailsSchema)
        .handler(({ input: { id, page, filters }, context: { currentUser, mcpAccess } }) => {
            const { isOwner, ownerId, viewerId, owner, activeMediaTypes, view } = resolveDynamicListAccess(id, currentUser, mcpAccess);
            const { perPage: _p, ...results } = dynamicListReads.getResults(ownerId, view.spec, { page, filters, viewerId });

            return {
                owner,
                isOwner,
                results,
                activeMediaTypes,
                view: {
                    id: view.id,
                    profilePosition: view.profilePosition,
                    spec: isOwner ? view.spec : dynamicListReads.redactInactiveDynamicListSpec(view.spec, activeMediaTypes),
                },
            };
        }),

    getFilters: mediaPublicProcedure
        .input(strictIdSchema)
        .handler(({ input: { id }, context: { currentUser, mcpAccess } }) => {
            const { ownerId, view } = resolveDynamicListAccess(id, currentUser, mcpAccess);
            return dynamicListReads.getFilterOptions(ownerId, view.spec);
        }),

    preview: mediaReadProcedure
        .input(dynamicListPreviewSchema)
        .handler(({ input: { spec, page }, context: { currentUser } }) => {
            return dynamicListReads.getResults(currentUser.id, spec, { page });
        }),

    previewSummary: authedProcedure
        .input(dynamicListSpecSchema)
        .handler(({ input, context: { currentUser } }) => {
            return dynamicListReads.getSummary(currentUser.id, input);
        }),

    create: mediaWriteProcedure
        .input(dynamicListSpecSchema)
        .handler(async ({ input, context: { currentUser } }) => {
            const created = dynamicListMutations.create(currentUser.id, input);
            const unlockedAchievements = await achievementService.evaluateTriggers(currentUser.id, "dynamic-list");

            return { ...created, unlockedAchievements };
        }),

    update: authedProcedure
        .input(dynamicListUpdateSchema)
        .handler(({ input: { id, spec }, context: { currentUser } }) => {
            return dynamicListMutations.update(currentUser.id, id, spec);
        }),

    delete: authedProcedure
        .input(strictIdSchema)
        .handler(({ input: { id }, context: { currentUser } }) => {
            return dynamicListMutations.remove(currentUser.id, id);
        }),
};
