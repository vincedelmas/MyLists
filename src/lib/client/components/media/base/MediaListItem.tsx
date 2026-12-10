import {formatRating} from "@/lib/client/ratings";
import {MediaType, Status} from "@/lib/utils/enums";
import {ExtractListByType} from "@/lib/types/query.options.types";
import {mediaConfig} from "@/lib/client/components/media/media-config";


interface MediaListItemProps<T extends MediaType> {
    mediaType: T;
    isCurrent: boolean;
    isConnected: boolean;
    showMediaType?: boolean;
    isMediaTypeActive: boolean;
    onEdited?: () => Promise<void>;
    allStatuses: readonly Status[];
    userMedia: ExtractListByType<T>;
}


export const MediaListItem = <T extends MediaType>(props: MediaListItemProps<T>) => {
    const {
        mediaType, isCurrent, isConnected, isMediaTypeActive, allStatuses,
        userMedia, onEdited, showMediaType,
    } = props;

    const MediaItemComponent = mediaConfig[mediaType].mediaListCard;
    const rating = formatRating(userMedia.ratingSystem, userMedia.rating);

    return (
        <MediaItemComponent
            rating={rating}
            onEdited={onEdited}
            isCurrent={isCurrent}
            mediaType={mediaType}
            userMedia={userMedia}
            isConnected={isConnected}
            allStatuses={allStatuses}
            showMediaType={showMediaType}
            isMediaTypeActive={isMediaTypeActive}
        />
    );
};
