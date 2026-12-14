import {MediaType} from "@/lib/utils/enums";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {UserMediaItem} from "@/lib/types/query.options.types";
import {resolveMediaTypeActive} from "@/lib/utils/media/list-activation";
import {MediaListItem} from "@/lib/client/components/media/base/MediaListItem";
import {MediaListGrid} from "@/lib/client/components/media/base/MediaListGrid";
import {getMediaDefinition} from "@/lib/media-definitions/definition.registry";


interface MediaGridProps {
    isCurrent: boolean;
    mediaType: MediaType;
    isConnected?: boolean;
    mediaItems: UserMediaItem[];
}


export const MediaGrid = ({ isCurrent, isConnected, mediaItems, mediaType }: MediaGridProps) => {
    const { currentUser } = useAuth();
    const connected = isConnected ?? !!currentUser;

    const allStatuses = getMediaDefinition(mediaType).statuses;
    const isMediaTypeActive = resolveMediaTypeActive(currentUser?.settings, mediaType);

    return (
        <MediaListGrid>
            {mediaItems.map((userMedia) =>
                <MediaListItem
                    userMedia={userMedia}
                    isCurrent={isCurrent}
                    mediaType={mediaType}
                    key={userMedia.mediaId}
                    isConnected={connected}
                    allStatuses={allStatuses}
                    isMediaTypeActive={isMediaTypeActive}
                />
            )}
        </MediaListGrid>
    );
};
