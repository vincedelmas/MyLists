import type {SharedLinkTarget} from "@/lib/schemas/shared-links.schema";
import {postEnableSharedLink, postRevokeSharedLink} from "@/lib/server/functions/shared-links";
import {createMutationHook} from "@/lib/client/react-query/query-mutations/create-mutation-hook";
import {ownSharedLinksQueryKey} from "@/lib/client/react-query/query-options/shared-links.options";


export const useEnableSharedLinkMutation = createMutationHook(
    (data: SharedLinkTarget) => postEnableSharedLink({ data }), {
        invalidation: "none",
        mutationKey: ["shared-links", "enable"],
        invalidateKeys: [ownSharedLinksQueryKey],
        successToastMessage: "Share link enabled!",
    });


export const useRevokeSharedLinkMutation = createMutationHook(
    (id: number) => postRevokeSharedLink({ data: { id } }), {
        invalidation: "none",
        mutationKey: ["shared-links", "revoke"],
        successToastMessage: "Share link revoked.",
        invalidateKeys: [ownSharedLinksQueryKey, ["shared-list"], ["shared-list-filters"]],
    });
