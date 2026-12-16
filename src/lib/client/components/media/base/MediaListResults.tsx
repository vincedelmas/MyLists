import type {MediaType} from "@/lib/utils/enums";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {toItemKey} from "@/lib/utils/media/item-key";
import type {UserMediaItem} from "@/lib/types/query.options.types";
import {resolveMediaTypeActive} from "@/lib/utils/media/list-activation";
import {MediaListGrid} from "@/lib/client/components/media/base/MediaListGrid";
import {MediaListItem} from "@/lib/client/components/media/base/MediaListItem";
import {getMediaDefinition} from "@/lib/media-definitions/definition.registry";
import {MediaListResultsTable} from "@/lib/client/components/media/base/MediaListResultsTable";


export type MediaListResultItem = UserMediaItem & {
    mediaType: MediaType;
};


export interface MediaListResultsProps {
    isCurrent: boolean;
    isConnected: boolean;
    showMediaType?: boolean;
    display: "grid" | "table";
    items: MediaListResultItem[];
    onEdited?: () => Promise<void>;
}


export const MediaListResults = ({ display, showMediaType = false, ...rest }: MediaListResultsProps) => {
    const { currentUser } = useAuth();
    const { items, isCurrent, isConnected, onEdited } = rest;

    if (display === "table") {
        return (
            <MediaListResultsTable
                {...rest}
            />
        );
    }

    return (
        <MediaListGrid>
            {items.map(item =>
                <MediaListItem
                    userMedia={item}
                    onEdited={onEdited}
                    key={toItemKey(item)}
                    isCurrent={isCurrent}
                    isConnected={isConnected}
                    mediaType={item.mediaType}
                    showMediaType={showMediaType}
                    allStatuses={getMediaDefinition(item.mediaType).statuses}
                    isMediaTypeActive={isCurrent || resolveMediaTypeActive(currentUser?.settings, item.mediaType)}
                />
            )}
        </MediaListGrid>
    );
};
