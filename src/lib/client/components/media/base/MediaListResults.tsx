import type {MediaType} from "@/lib/utils/enums";
import {toItemKey} from "@/lib/utils/media/item-key";
import type {UserMediaItem} from "@/lib/types/query.options.types";
import {MediaListGrid} from "@/lib/client/components/media/base/MediaListGrid";
import {MediaListItem} from "@/lib/client/components/media/base/MediaListItem";
import {MediaListResultsTable} from "@/lib/client/components/media/base/MediaListResultsTable";
import {ALL_MEDIA_TYPES, getMediaDefinition} from "@/lib/media-definitions/definition.registry";


export type MediaListResultItem = UserMediaItem & {
    mediaType: MediaType;
};


export interface MediaListResultsProps {
    isCurrent: boolean;
    isConnected: boolean;
    display: "grid" | "table";
    items: MediaListResultItem[];
    onEdited: () => Promise<void>;
    activeMediaTypes?: readonly MediaType[];
}


export const MediaListResults = (props: MediaListResultsProps) => {
    const { items, display, isCurrent, isConnected, onEdited, activeMediaTypes = ALL_MEDIA_TYPES } = props;

    if (display === "table") {
        return (
            <MediaListResultsTable
                {...props}
            />
        );
    }

    return (
        <MediaListGrid>
            {items.map(item =>
                <MediaListItem
                    userMedia={item}
                    onEdited={onEdited}
                    showMediaType={true}
                    key={toItemKey(item)}
                    isCurrent={isCurrent}
                    isConnected={isConnected}
                    mediaType={item.mediaType}
                    allStatuses={getMediaDefinition(item.mediaType).statuses}
                    isMediaTypeActive={activeMediaTypes.includes(item.mediaType)}
                />
            )}
        </MediaListGrid>
    );
};
