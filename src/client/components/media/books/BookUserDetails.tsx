import {MediaType, Status, UpdateType} from "@/shared/utils/enums";
import {UpdateRedo} from "@/client/components/media/base/UpdateRedo";
import {UpdateInput} from "@/client/components/media/base/UpdateInput";
import {UpdateRating} from "@/client/components/media/base/UpdateRating";
import type {MediaUserDetailsProps} from "@/client/components/media/media-config.types";


export const BooksUserDetails = ({ userMedia, backlogMode, updateUserMediaMutation }: MediaUserDetailsProps<typeof MediaType.BOOKS>) => {
    if (userMedia.status === Status.PLANNED) return null;

    return (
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
    );
};
