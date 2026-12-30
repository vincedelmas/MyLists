import {orpc} from "@/client/rpc/client";
import {createMutationHook} from "@/client/rpc/mutations/create-mutation-hook";


export const useEnableSharedLinkMutation = createMutationHook(orpc.sharedLinks.enable, {
    invalidation: "none",
    successToastMessage: "Share link enabled!",
    invalidateKeys: [orpc.sharedLinks.getOwn.queryKey()],
});


export const useRevokeSharedLinkMutation = createMutationHook(orpc.sharedLinks.revoke, {
    invalidation: "none",
    successToastMessage: "Share link revoked.",
    invalidateKeys: [
        orpc.sharedLinks.getOwn.queryKey(),
        orpc.sharedLinks.getList.key(),
        orpc.sharedLinks.getFilters.key(),
    ],
});
