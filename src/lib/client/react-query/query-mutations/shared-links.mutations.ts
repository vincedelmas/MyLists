import type {SharedLinkTarget} from "@/lib/schemas/shared-links.schema";
import {createMutationHook} from "@/lib/client/react-query/query-mutations/create-mutation-hook";
import {ownSharedLinksQueryKey} from "@/lib/client/react-query/query-options/shared-links.options";
import {postEnableSharedLink, postRegenerateSharedLink, postRevokeAllSharedLinks, postRevokeSharedLink} from "@/lib/server/functions/shared-links";


export const useEnableSharedLinkMutation = createMutationHook(
    (data: SharedLinkTarget) => postEnableSharedLink({ data }),
    {
        invalidation: "none",
        mutationKey: ["shared-links", "enable"],
        invalidateKeys: [ownSharedLinksQueryKey],
        successToastMessage: "Share link enabled!",
    },
);


export const useRegenerateSharedLinkMutation = createMutationHook(
    (id: number) => postRegenerateSharedLink({ data: { id } }),
    {
        invalidation: "none",
        mutationKey: ["shared-links", "regenerate"],
        invalidateKeys: [ownSharedLinksQueryKey],
        successToastMessage: "Share link regenerated. The previous link no longer works.",
    },
);


export const useRevokeSharedLinkMutation = createMutationHook(
    (id: number) => postRevokeSharedLink({ data: { id } }),
    {
        invalidation: "none",
        mutationKey: ["shared-links", "revoke"],
        invalidateKeys: [ownSharedLinksQueryKey],
        successToastMessage: "Share link revoked.",
    },
);


export const useRevokeAllSharedLinksMutation = createMutationHook(() => postRevokeAllSharedLinks(),
    {
        invalidation: "none",
        mutationKey: ["shared-links", "revoke-all"],
        invalidateKeys: [ownSharedLinksQueryKey],
        successToastMessage: "All share links revoked.",
    },
);
