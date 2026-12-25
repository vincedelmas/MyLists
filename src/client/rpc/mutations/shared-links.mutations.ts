import {rpc} from "@/client/rpc/client";
import {createMutationHook} from "@/client/rpc/mutations/create-mutation-hook";
import {ownSharedLinksQueryKey} from "@/client/rpc/queries/shared-links.options";


export const useEnableSharedLinkMutation = createMutationHook(
    rpc.sharedLinks.enable, {
        invalidation: "none",
        mutationKey: ["shared-links", "enable"],
        invalidateKeys: [ownSharedLinksQueryKey],
        successToastMessage: "Share link enabled!",
    });


export const useRevokeSharedLinkMutation = createMutationHook(
    (id: number) => rpc.sharedLinks.revoke({ id }), {
        invalidation: "none",
        mutationKey: ["shared-links", "revoke"],
        successToastMessage: "Share link revoked.",
        invalidateKeys: [ownSharedLinksQueryKey, ["shared-list"], ["shared-list-filters"]],
    });
