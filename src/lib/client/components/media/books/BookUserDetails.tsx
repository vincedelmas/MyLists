import {MediaType, Status, UpdateType} from "@/lib/utils/enums";
import {UpdateRedo} from "@/lib/client/components/media/base/UpdateRedo";
import {UpdateInput} from "@/lib/client/components/media/base/UpdateInput";
import {UpdateRating} from "@/lib/client/components/media/base/UpdateRating";
import {UpdateStatus} from "@/lib/client/components/media/base/UpdateStatus";
import type {MediaUserDetailsProps} from "@/lib/client/components/media/media-config.types";


export const BooksUserDetails = ({ userMedia, mediaType, backlogMode, updateUserMediaMutation }: MediaUserDetailsProps<typeof MediaType.BOOKS>) => {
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
                        <div>Pages</div>
                        <UpdateInput
                            payloadName={"actualPage"}
                            updateType={UpdateType.PAGE}
                            total={userMedia.customPages}
                            initValue={userMedia.actualPage}
                            updateInput={updateUserMediaMutation}
                        />
                    </div>
                    <div className="flex justify-between items-center">
                        <div>Rating</div>
                        <UpdateRating
                            disabled={backlogMode}
                            rating={userMedia.rating}
                            onUpdateMutation={updateUserMediaMutation}
                        />
                    </div>
                    <UpdateRedo
                        name={"Re-read"}
                        redo={userMedia.redo}
                        updateRedo={updateUserMediaMutation}
                    />
                </>
            }
        </>
    );
};
