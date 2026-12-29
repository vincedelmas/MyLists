import {orpc, rpc} from "@/client/rpc/client";
import {createMutationHook} from "@/client/rpc/mutations/create-mutation-hook";


export const useEnableSharedLinkMutation = createMutationHook(
    rpc.sharedLinks.enable, {
        invalidation: "none",
        mutationKey: ["shared-links", "enable"],
        invalidateKeys: [orpc.sharedLinks.getOwn.queryKey()],
        successToastMessage: "Share link enabled!",
    });


export const useRevokeSharedLinkMutation = createMutationHook(
    (id: number) => rpc.sharedLinks.revoke({ id }), {
        invalidation: "none",
        mutationKey: ["shared-links", "revoke"],
        successToastMessage: "Share link revoked.",
        invalidateKeys: [
            orpc.sharedLinks.getOwn.queryKey(),
            orpc.sharedLinks.getList.key(),
            orpc.sharedLinks.getFilters.key(),
        ],
    });
