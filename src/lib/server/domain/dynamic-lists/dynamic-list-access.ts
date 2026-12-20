import {DenialReason, type MediaType} from "@/lib/utils/enums";
import {toActor} from "@/lib/server/authorization";
import {getContainer} from "@/lib/server/core/container";
import {UnauthorizedError} from "@/lib/utils/error-classes";
import {mcpRequestContext} from "@/lib/server/core/mcp/tool-context";
import {dynamicListsRepository} from "@/lib/server/domain/dynamic-lists/dynamic-lists.repository";


export const resolveDynamicListAccess = async (id: number, currentUser?: Parameters<typeof toActor>[0]) => {
    const access = mcpRequestContext.getStore();
    if (access) {
        return {
            isOwner: true,
            ownerId: access.userId,
            viewerId: access.userId,
            activeMediaTypes: [] as MediaType[],
            owner: { username: access.username },
            view: dynamicListsRepository.get(access.userId, id),
        };
    }

    const owner = dynamicListsRepository.getOwner(id);
    const isOwner = currentUser?.id === owner.id;

    if (!isOwner) {
        const container = await getContainer();
        const decision = await container.services.authorization.decideProfile(toActor(currentUser), owner);

        if (!decision.allowed) {
            throw new UnauthorizedError(decision.reason === DenialReason.PROFILE_RESTRICTED ? "restricted" : "private");
        }
    }

    return {
        isOwner,
        ownerId: owner.id,
        viewerId: currentUser?.id,
        owner: { username: owner.username },
        activeMediaTypes: owner.activeMediaTypes,
        view: dynamicListsRepository.get(owner.id, id),
    };
};
