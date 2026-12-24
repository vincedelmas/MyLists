import {strictIdSchema} from "@/shared/schemas/common.schema";
import {sharedLinkTargetSchema, sharedListReadSchema} from "@/shared/schemas/shared-links.schema";
import {authedProcedure, sharedLinkPublicProcedure} from "@/server/rpc/procedures";


export const sharedLinksRouter = {
    getOwn: authedProcedure.handler(({ context: { container, currentUser } }) => {
        return container.services.sharedLinks.getOwnLinks(currentUser.id);
    }),

    enable: authedProcedure
        .input(sharedLinkTargetSchema)
        .handler(({ input, context: { container, currentUser } }) => {
            return container.services.sharedLinks.enableLink(currentUser.id, input);
        }),

    revoke: authedProcedure
        .input(strictIdSchema)
        .handler(({ input: { id }, context: { container, currentUser } }) => {
            container.services.sharedLinks.revokeLink(currentUser.id, id);
        }),

    getList: sharedLinkPublicProcedure
        .input(sharedListReadSchema)
        .handler(({ input: { token, filters }, context: { container } }) => {
            return container.services.sharedLinks.getSharedList(token, filters);
        }),

    getFilters: sharedLinkPublicProcedure
        .input(sharedListReadSchema)
        .handler(({ input: { token }, context: { container } }) => {
            return container.services.sharedLinks.getSharedListFilters(token);
        }),
};
