import {MediaType, Status} from "@/shared/utils/enums";
import {UpdateRedo} from "@/client/components/media/base/UpdateRedo";
import {UpdateRating} from "@/client/components/media/base/UpdateRating";
import type {MediaUserDetailsProps} from "@/client/components/media/media-config.types";


export const MoviesUserDetails = ({ userMedia, backlogMode, updateUserMediaMutation }: MediaUserDetailsProps<typeof MediaType.MOVIES>) => {
    if (userMedia.status === Status.PLANNED) return null;

    return (
        <>
            <UpdateRating
                disabled={backlogMode}
                rating={userMedia.rating}
                onUpdateMutation={updateUserMediaMutation}
            />
            <UpdateRedo
                name={"Re-watched"}
                redo={userMedia.redo}
                updateRedo={updateUserMediaMutation}
            />
        </>
    );
};
