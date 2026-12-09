import type {ChangeEventHandler, ReactNode} from "react";
import type {Status} from "@/lib/utils/enums";
import type {ListPagination} from "@/lib/types/query.options.types";
import {MediaBrowseToolbar} from "@/lib/client/components/media/browse/MediaBrowseToolbar";
import {createToolbarStatusSelect} from "@/lib/client/components/media/browse/media-browse.config";


interface HeaderProps {
    search: string;
    isGrid: boolean;
    status?: Status[];
    trailing?: ReactNode;
    onGridClick: () => void;
    filterControl?: ReactNode;
    pagination: ListPagination;
    allStatuses: readonly Status[];
    onSearchChange: ChangeEventHandler<HTMLInputElement>;
    onSortChange: ({ sorting }: { sorting: string }) => void;
    onStatusChange: ({ status }: { status?: Status[] }) => void;
}


export const Header = (props: HeaderProps) => {
    const {
        allStatuses, search, status, isGrid, trailing, filterControl,
        onGridClick, onSearchChange, pagination, onSortChange, onStatusChange,
    } = props;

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
                createToolbarStatusSelect(allStatuses, status, next => onStatusChange({ status: next })),
                {
                    key: "sorting",
                    label: "Sort media list",
                    value: pagination.sorting,
                    onChange: sorting => onSortChange({ sorting }),
                    items: pagination.availableSorting.map(sort => ({ label: sort, value: sort })),
                },
            ]}
        />
    );
};
