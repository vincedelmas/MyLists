import {useState} from "react";
import {Link} from "@tanstack/react-router";
import {toItemKey} from "@/lib/utils/media/item-key";
import {DEFAULT_DASH_FALLBACK} from "@/lib/utils/constants";
import {DataTable} from "@/lib/client/components/general/DataTable";
import {mediaConfig} from "@/lib/client/components/media/media-config";
import {flexRender, useTable, type ColumnDef} from "@tanstack/react-table";
import {ALL_MEDIA_TYPES} from "@/lib/media-definitions/definition.registry";
import {mediaTableFeatures} from "@/lib/client/components/media/media-table-features";
import {UserMediaEditDialog} from "@/lib/client/components/media/base/UserMediaEditDialog";
import {MediaTypeIcon, MediaTypeText} from "@/lib/client/components/media/base/MediaTypeIndicator";
import type {MediaListResultItem, MediaListResultsProps} from "@/lib/client/components/media/base/MediaListResults";


export const MediaListResultsTable = ({ items, isCurrent, isConnected, onEdited, activeMediaTypes = ALL_MEDIA_TYPES }: MediaListResultsProps) => {
    const mediaTypes = [...new Set(items.map(item => item.mediaType))];
    const [editingItem, setEditingItem] = useState<MediaListResultItem | null>(null);

    const columnsByType = new Map(mediaTypes.map(mediaType => [mediaType, mediaConfig[mediaType].mediaListColumns({
        mediaType,
        isCurrent,
        isConnected,
        onAdded: onEdited,
        isMediaTypeActive: activeMediaTypes.includes(mediaType),
        onEdit: mediaId => setEditingItem(items.find(item => item.mediaType === mediaType && item.mediaId === mediaId)!),
    }) as ColumnDef<typeof mediaTableFeatures, MediaListResultItem>[]]));

    const definitions = new Map([...columnsByType.values()].flat()
        .map(column => [column.id ?? ("accessorKey" in column ? column.accessorKey : ""), column]));

    const columns: ColumnDef<typeof mediaTableFeatures, MediaListResultItem>[] = [];

    columns.push({
        id: "name",
        header: "Name",
        cell: ({ row: { original } }) => (
            <Link
                to="/details/$mediaType/$mediaId"
                params={{ mediaType: original.mediaType, mediaId: original.mediaId }}
            >
                {original.mediaName}
            </Link>
        ),
    });

    if (mediaTypes.length > 1) {
        columns.push({
            id: "mediaType",
            header: "Media type",
            cell: ({ row: { original } }) => (
                <div className="flex items-center gap-2">
                    <MediaTypeIcon mediaType={original.mediaType}/>
                    <MediaTypeText mediaType={original.mediaType}/>
                </div>
            ),
        });
    }

    const personalColumns = ["status", "progress", "information", ...(isConnected ? ["actions"] : [])];

    for (const id of personalColumns) {
        const definition = definitions.get(id);
        if (!definition) continue;

        columns.push({
            ...definition,
            cell: context => {
                const item = context.row.original;
                const column = columnsByType.get(item.mediaType)!
                    .find(column => (column.id ?? ("accessorKey" in column ? column.accessorKey : "")) === id);

                return column?.cell
                    ? flexRender(column.cell, context)
                    : id === "status" ? item.status : DEFAULT_DASH_FALLBACK;
            },
        });
    }

    const table = useTable({
        columns,
        data: items,
        getRowId: toItemKey,
        manualPagination: true,
        features: mediaTableFeatures,
    });

    return (
        <>
            <DataTable
                table={table}
                ariaLabel="Media results"
            />

            {editingItem &&
                <UserMediaEditDialog
                    dialogOpen={true}
                    onEdited={onEdited}
                    mediaId={editingItem.mediaId}
                    mediaName={editingItem.mediaName}
                    mediaType={editingItem.mediaType}
                    onOpenChange={() => setEditingItem(null)}
                />
            }
        </>
    );
};
