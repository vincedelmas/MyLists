import {toActor} from "@/server/authorization";
import {getContainer} from "@/server/core/container";
import type {McpAccess} from "@/server/mcp/tool-context";
import * as dynamicListReads from "./dynamic-lists.reads";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {DenialReason, type MediaType} from "@/shared/utils/enums";


export const resolveDynamicListAccess = (id: number, currentUser?: Parameters<typeof toActor>[0], mcpAccess?: McpAccess) => {
    if (mcpAccess) {
        return {
            isOwner: true,
            ownerId: mcpAccess.userId,
            viewerId: mcpAccess.userId,
            activeMediaTypes: [] as MediaType[],
            owner: { username: mcpAccess.username },
            view: dynamicListReads.get(mcpAccess.userId, id),
        };
    }

    const owner = dynamicListReads.getOwner(id);
    const isOwner = currentUser?.id === owner.id;

    if (!isOwner) {
        const container = getContainer();
        const decision = container.services.authorization.decideProfile(toActor(currentUser), owner);

        if (!decision.allowed) {
            throw rpcErrors.PROFILE_ACCESS_DENIED({
                data: { visibility: decision.reason === DenialReason.PROFILE_RESTRICTED ? "restricted" : "private" },
            });
        }
    }

    return {
        isOwner,
        ownerId: owner.id,
        viewerId: currentUser?.id,
        owner: { username: owner.username },
        activeMediaTypes: owner.activeMediaTypes,
        view: dynamicListReads.get(owner.id, id),
    };
};
