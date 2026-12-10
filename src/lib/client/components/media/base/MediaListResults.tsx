import type {MediaType} from "@/lib/utils/enums";
import {toItemKey} from "@/lib/utils/media/item-key";
import type {UserMediaItem} from "@/lib/types/query.options.types";
import {MediaListGrid} from "@/lib/client/components/media/base/MediaListGrid";
import {MediaListItem} from "@/lib/client/components/media/base/MediaListItem";
import {MediaListResultsTable} from "@/lib/client/components/media/base/MediaListResultsTable";
import {getMediaDefinition} from "@/lib/media-definitions/definition.registry";


export type MediaListResultItem = UserMediaItem & {
    mediaType: MediaType;
};


export interface MediaListResultsProps {
    isCurrent: boolean;
    isConnected: boolean;
    display: "grid" | "table";
    items: MediaListResultItem[];
    onEdited: () => Promise<void>;
}


export const MediaListResults = ({ display, ...tableProps }: MediaListResultsProps) => {
    const { items, isCurrent, isConnected, onEdited } = tableProps;

    if (display === "table") {
        return (
            <MediaListResultsTable
                {...tableProps}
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
                    isMediaTypeActive={true}
                    allStatuses={getMediaDefinition(item.mediaType).statuses}
                />
            )}
        </MediaListGrid>
    );
};
