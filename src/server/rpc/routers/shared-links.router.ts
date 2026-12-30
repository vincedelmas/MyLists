import {strictIdSchema} from "@/shared/schemas/common.schema";
import * as sharedLinkReads from "@/server/domain/shared-links/shared-links.reads";
import {authedProcedure, sharedLinkPublicProcedure} from "@/server/rpc/procedures";
import * as sharedLinkMutations from "@/server/domain/shared-links/shared-links.mutations";
import {sharedLinkTargetSchema, sharedListReadSchema} from "@/shared/schemas/shared-links.schema";


export const sharedLinksRouter = {
    getOwn: authedProcedure.handler(({ context: { currentUser } }) => {
        return sharedLinkReads.getOwn(currentUser.id);
    }),

    enable: authedProcedure
        .input(sharedLinkTargetSchema)
        .handler(({ input, context: { currentUser } }) => {
            return sharedLinkMutations.enable(currentUser.id, input);
        }),

    revoke: authedProcedure
        .input(strictIdSchema)
        .handler(({ input: { id }, context: { currentUser } }) => {
            sharedLinkMutations.revoke(currentUser.id, id);
        }),

    getList: sharedLinkPublicProcedure
        .input(sharedListReadSchema)
        .handler(({ input: { token, filters } }) => {
            return sharedLinkReads.getList(token, filters);
        }),

    getFilters: sharedLinkPublicProcedure
        .input(sharedListReadSchema)
        .handler(({ input: { token } }) => {
            return sharedLinkReads.getFilters(token);
        }),
};
