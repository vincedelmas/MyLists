import {MediaType, Status} from "@/shared/utils/enums";
import {UpdateRating} from "@/client/components/media/base/UpdateRating";
import {UpdateStatus} from "@/client/components/media/base/UpdateStatus";
import {UpdatePlatform} from "@/client/components/media/games/UpdatePlatform";
import {UpdatePlaytime} from "@/client/components/media/games/UpdatePlaytime";
import type {MediaUserDetailsProps} from "@/client/components/media/media-config.types";
import {UpdateAchievements} from "@/client/components/media/games/UpdateAchievements";


export const GamesUserDetails = ({ userMedia, mediaType, backlogMode, updateUserMediaMutation }: MediaUserDetailsProps<typeof MediaType.GAMES>) => {
    return (
        <>
            <UpdateStatus
                mediaType={mediaType}
                status={userMedia.status}
                updateStatus={updateUserMediaMutation}
            />
            <UpdatePlatform
                disabled={backlogMode}
                mediaId={userMedia.mediaId}
                platform={userMedia.platform}
                updatePlatform={updateUserMediaMutation}
            />
            {userMedia.status !== Status.PLANNED &&
                <>
                    <UpdatePlaytime
                        playtimeInMin={userMedia.playtime ?? 0}
                        updatePlaytime={updateUserMediaMutation}
                    />
                    <UpdateAchievements
                        disabled={backlogMode}
                        updateAchievements={updateUserMediaMutation}
                        achievementsTotal={userMedia.achievementsTotal}
                        achievementsUnlocked={userMedia.achievementsUnlocked}
                    />
                    <div className="flex justify-between items-center">
                        <div>Rating</div>
                        <UpdateRating
                            disabled={backlogMode}
                            rating={userMedia.rating}
                            onUpdateMutation={updateUserMediaMutation}
                        />
                    </div>
                </>
            }
        </>
    );
};
