import {orpc} from "@/client/rpc/client";
import {createMutationHook} from "@/client/rpc/mutations/create-mutation-hook";


export const useSetProfilePinMutation = createMutationHook(orpc.profile.setPin, {
    invalidation: "active",
    successToastMessage: "Profile pins updated!",
});
