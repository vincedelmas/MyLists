import type {ProfilePinItem} from "@/shared/schemas/media-lists.schema";
import {postSetProfilePin} from "@/server/functions/profile-pins";
import {createMutationHook} from "@/client/react-query/query-mutations/create-mutation-hook";


export const useSetProfilePinMutation = createMutationHook(
    (data: ProfilePinItem & { pinned: boolean }) => postSetProfilePin({ data }),
    {
        mutationKey: ["profile-pins"],
        invalidation: "active",
        successToastMessage: "Profile pins updated!",
    },
);
