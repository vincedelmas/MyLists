import {MediaType, Status} from "@/shared/utils/enums";
import {ChangeEventHandler, ReactNode} from "react";
import {getMediaSortLabel} from "@/shared/utils/media/sorting";
import type {ListPagination} from "@/client/react-query/query.options.types";
import type {MediaSortKey} from "@/shared/media-definitions/base/media-sorting";
import {getMediaDefinition} from "@/shared/media-definitions/definition.registry";
import {MediaBrowseToolbar} from "@/client/components/media/browse/MediaBrowseToolbar";
import {createToolbarStatusSelect} from "@/client/components/media/browse/media-browse.config";


interface HeaderProps {
    search: string;
    isGrid: boolean;
    status?: Status[];
    trailing?: ReactNode;
    mediaType: MediaType;
    onGridClick: () => void;
    filterControl?: ReactNode;
    pagination: ListPagination;
    onSearchChange: ChangeEventHandler<HTMLInputElement>;
    onStatusChange: ({ status }: { status?: Status[] }) => void;
    onSortChange: ({ sorting }: { sorting: MediaSortKey }) => void;
}


export const Header = (props: HeaderProps) => {
    const {
        mediaType, search, status, isGrid, trailing, filterControl,
        onGridClick, onSearchChange, pagination, onSortChange, onStatusChange,
    } = props;

    const definition = getMediaDefinition(mediaType);

    return (
        <MediaBrowseToolbar
            isGrid={isGrid}
            search={search}
            trailing={trailing}
            onGridClick={onGridClick}
            filterControl={filterControl}
            onSearchChange={onSearchChange}
            searchLabel="Search this media list"
            searchPlaceholder="Search this list..."
            selects={[
                createToolbarStatusSelect(definition.statuses, status, next => onStatusChange({ status: next })),
                {
                    key: "sorting",
                    label: "Sort media list",
                    value: pagination.sorting,
                    onChange: sorting => onSortChange({ sorting: sorting as MediaSortKey }),
                    items: pagination.availableSorting.map(s => ({ value: s, label: getMediaSortLabel(definition, s) })),
                },
            ]}
        />
    );
};
