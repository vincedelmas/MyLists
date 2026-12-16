import {MediaType, Status} from "@/lib/utils/enums";
import {UpdateRedo} from "@/lib/client/components/media/base/UpdateRedo";
import {UpdateRating} from "@/lib/client/components/media/base/UpdateRating";
import {UpdateStatus} from "@/lib/client/components/media/base/UpdateStatus";
import type {MediaUserDetailsProps} from "@/lib/client/components/media/media-config.types";


export const MoviesUserDetails = ({ userMedia, mediaType, backlogMode, updateUserMediaMutation }: MediaUserDetailsProps<typeof MediaType.MOVIES>) => {
    return (
        <>
            <UpdateStatus
                mediaType={mediaType}
                status={userMedia.status}
                updateStatus={updateUserMediaMutation}
            />
            {userMedia.status !== Status.PLANNED &&
                <>
                    <div className="flex justify-between items-center">
                        <div>Rating</div>
                        <UpdateRating
                            disabled={backlogMode}
                            rating={userMedia.rating}
                            onUpdateMutation={updateUserMediaMutation}
                        />
                    </div>
                    <UpdateRedo
                        name={"Re-watched"}
                        redo={userMedia.redo}
                        updateRedo={updateUserMediaMutation}
                    />
                </>
            }
        </>
    );
};
