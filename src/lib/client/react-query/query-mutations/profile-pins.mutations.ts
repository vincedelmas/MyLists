import {useMutation} from "@tanstack/react-query";
import type {ProfilePinItem} from "@/lib/schemas/profile-pins.schema";
import {postSetProfilePin} from "@/lib/server/functions/profile-pins";


export const useSetProfilePinMutation = () => {
    return useMutation({
        mutationKey: ["profile-pins"],
        mutationFn: (data: ProfilePinItem & { pinned: boolean }) => postSetProfilePin({ data }),
        meta: {
            invalidation: "active",
            successToastMessage: "Profile pins updated!",
        },
    });
};
