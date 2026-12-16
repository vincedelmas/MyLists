import {useState} from "react";
import {MediaType, Status} from "@/lib/utils/enums";
import {formatRating} from "@/lib/client/ratings";
import {canShowProgress} from "@/lib/utils/media/status";
import type {ExtractListByType} from "@/lib/types/query.options.types";
import {mediaConfig} from "@/lib/client/components/media/media-config";
import {QuickAddMedia} from "@/lib/client/components/media/base/QuickAddMedia";
import {DisplayRating} from "@/lib/client/components/media/base/DisplayRating";
import {DisplayComment} from "@/lib/client/components/media/base/DisplayComment";
import {DisplayFavorite} from "@/lib/client/components/media/base/DisplayFavorite";
import {DisplayRedoValue} from "@/lib/client/components/media/base/DisplayRedoValue";
import {MediaListIndicator} from "@/lib/client/components/media/base/MediaListIndicator";
import {UserMediaEditDialog} from "@/lib/client/components/media/base/UserMediaEditDialog";
import {MediaCardEditAction} from "@/lib/client/components/media/base/MediaCardEditAction";
import {
    MediaCard,
    MediaCardFooter,
    MediaCardLeftCorner,
    MediaCardMeta,
    MediaCardRightCorner,
    MediaCardSignals,
    MediaCardStatus,
    MediaCardTitle,
    MediaCardType,
} from "@/lib/client/components/media/base/MediaCard";


interface MediaListItemProps<T extends MediaType> {
    mediaType: T;
    isCurrent: boolean;
    isConnected: boolean;
    showMediaType?: boolean;
    isMediaTypeActive: boolean;
    allStatuses: readonly Status[];
    onEdited?: () => Promise<void>;
    userMedia: ExtractListByType<T>;
}


export const MediaListItem = <T extends MediaType>(props: MediaListItemProps<T>) => {
    const [dialogOpen, setDialogOpen] = useState(false);
    const { onEdited, mediaType, userMedia, isCurrent, isConnected, allStatuses, showMediaType, isMediaTypeActive } = props;

    const config = mediaConfig[mediaType];
    const isCommon = isMediaTypeActive && userMedia.common;

    const rating = formatRating(userMedia.ratingSystem, userMedia.rating);
    const progressDisplay = canShowProgress(userMedia.status) ? config.renderProgress?.(userMedia) : null;

    const hasRedo = "redo" in userMedia && userMedia.redo > 0;
    const hasMetadata = userMedia.rating !== null || !!(userMedia.comment || userMedia.favorite) || hasRedo;

    return (
        <>
            <MediaCard item={userMedia} mediaType={mediaType}>
                {progressDisplay &&
                    <MediaCardLeftCorner>
                        {progressDisplay}
                    </MediaCardLeftCorner>
                }

                {isConnected && (isCurrent || !isCommon) &&
                    <MediaCardRightCorner>
                        {isCurrent ?
                            <MediaCardEditAction
                                label={`Edit ${userMedia.mediaName}`}
                                onClick={() => setDialogOpen(true)}
                            />
                            :
                            <QuickAddMedia
                                rounded={true}
                                onAdded={onEdited}
                                mediaType={mediaType}
                                allStatuses={allStatuses}
                                mediaId={userMedia.mediaId}
                                isMediaTypeActive={isMediaTypeActive}
                            />
                        }
                    </MediaCardRightCorner>
                }

                <MediaCardStatus>
                    {userMedia.status}
                </MediaCardStatus>

                {showMediaType && <MediaCardType mediaType={mediaType}/>}

                <MediaCardFooter>
                    <MediaCardTitle title={userMedia.mediaName} className="flex items-center gap-1.5 tracking-tight">
                        <span className="truncate">
                            {userMedia.mediaName}
                        </span>
                        {isConnected && !isCurrent && isCommon &&
                            <MediaListIndicator
                                presentation="icon"
                                className="ml-auto"
                                mediaName={userMedia.mediaName}
                            />
                        }
                    </MediaCardTitle>
                    {hasMetadata &&
                        <MediaCardMeta className="min-h-4">
                            <div className="pointer-events-auto shrink-0 font-semibold tabular-nums text-foreground [&>div]:text-xs
                            [&>button]:text-xs [&_svg]:size-3! @min-[128px]/media-card:[&_svg]:size-3! @min-[200px]/media-card:[&_svg]:size-3!">
                                {config.renderRating ?
                                    config.renderRating({
                                        value: userMedia.rating,
                                        userId: userMedia.userId,
                                        mediaId: userMedia.mediaId,
                                        ratingSystem: userMedia.ratingSystem,
                                    })
                                    : rating && <DisplayRating rating={rating}/>
                                }
                            </div>
                            <MediaCardSignals className="gap-2 @min-[128px]/media-card:gap-2 @min-[200px]/media-card:gap-2 [&_svg]:size-3!
                            @min-[128px]/media-card:[&_svg]:size-3! @min-[200px]/media-card:[&_svg]:size-3!">
                                {userMedia.comment &&
                                    <DisplayComment
                                        content={userMedia.comment}
                                    />
                                }
                                {userMedia.favorite &&
                                    <DisplayFavorite
                                        isFavorite={userMedia.favorite}
                                    />
                                }
                                {hasRedo &&
                                    <div className="flex items-center text-xs text-muted-foreground [&>button]:text-xs [&>div]:text-xs">
                                        {config.renderRedo ?
                                            config.renderRedo({
                                                compact: true,
                                                value: userMedia.redo,
                                                userId: userMedia.userId,
                                                mediaId: userMedia.mediaId,
                                                ratingSystem: userMedia.ratingSystem,
                                            })
                                            :
                                            <DisplayRedoValue redoValue={userMedia.redo}/>
                                        }
                                    </div>
                                }
                            </MediaCardSignals>
                        </MediaCardMeta>
                    }
                </MediaCardFooter>
            </MediaCard>

            <UserMediaEditDialog
                onEdited={onEdited}
                mediaType={mediaType}
                dialogOpen={dialogOpen}
                mediaId={userMedia.mediaId}
                mediaName={userMedia.mediaName}
                onOpenChange={() => setDialogOpen(false)}
            />
        </>
    );
};
