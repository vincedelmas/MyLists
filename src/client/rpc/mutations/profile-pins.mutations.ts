import type {ProfilePinItem} from "@/shared/schemas/media-lists.schema";
import {rpc} from "@/client/rpc/client";
import {createMutationHook} from "@/client/rpc/mutations/create-mutation-hook";


export const useSetProfilePinMutation = createMutationHook(
    (data: ProfilePinItem & { pinned: boolean }) => rpc.profile.setPin(data),
    {
        mutationKey: ["profile-pins"],
        invalidation: "active",
        successToastMessage: "Profile pins updated!",
    },
);
