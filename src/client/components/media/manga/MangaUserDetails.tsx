import {MediaType, Status, UpdateType} from "@/shared/utils/enums";
import {UpdateRedo} from "@/client/components/media/base/UpdateRedo";
import {UpdateInput} from "@/client/components/media/base/UpdateInput";
import {UpdateRating} from "@/client/components/media/base/UpdateRating";
import {UpdateStatus} from "@/client/components/media/base/UpdateStatus";
import type {MediaUserDetailsProps} from "@/client/components/media/media-config.types";


export const MangaUserDetails = ({ userMedia, mediaType, media, backlogMode, updateUserMediaMutation }: MediaUserDetailsProps<typeof MediaType.MANGA>) => {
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
                        <div>Chapters</div>
                        <UpdateInput
                            total={media.chapters}
                            payloadName={"currentChapter"}
                            updateType={UpdateType.CHAPTER}
                            initValue={userMedia.currentChapter}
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
                    {Boolean(media.chapters) &&
                        <UpdateRedo
                            name={"Re-read"}
                            redo={userMedia.redo}
                            updateRedo={updateUserMediaMutation}
                        />
                    }
                </>
            }
        </>
    );
};
