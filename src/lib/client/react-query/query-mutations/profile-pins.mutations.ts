import type {ProfilePinItem} from "@/lib/schemas/profile-pins.schema";
import {postSetProfilePin} from "@/lib/server/functions/profile-pins";
import {createMutationHook} from "@/lib/client/react-query/query-mutations/create-mutation-hook";


export const useSetProfilePinMutation = createMutationHook(
    (data: ProfilePinItem & { pinned: boolean }) => postSetProfilePin({ data }),
    {
        mutationKey: ["profile-pins"],
        invalidation: "active",
        successToastMessage: "Profile pins updated!",
    },
);
