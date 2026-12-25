import {rpc} from "@/client/rpc/client";
import {createMutationHook} from "@/client/rpc/mutations/create-mutation-hook";


export const useSetProfilePinMutation = createMutationHook(
    rpc.profile.setPin,
    {
        mutationKey: ["profile-pins"],
        invalidation: "active",
        successToastMessage: "Profile pins updated!",
    },
);
