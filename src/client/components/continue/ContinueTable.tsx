import {Link} from "@tanstack/react-router";
import {UpdateType} from "@/shared/utils/enums";
import {toItemKey} from "@/shared/utils/media/item-key";
import {Badge} from "@/client/components/ui/badge";
import {formatDateTime} from "@/shared/utils/formatting/date";
import {useTable, type ColumnDef} from "@tanstack/react-table";
import {DataTable} from "@/client/components/general/DataTable";
import {getMediaConfig} from "@/client/components/media/media-config";
import {ContinueAction} from "@/client/components/continue/ContinueAction";
import {getMediaDefinition} from "@/shared/media-definitions/definition.registry";
import {mediaTableFeatures} from "@/client/components/media/media-table-features";
import type {ContinueItem} from "@/client/react-query/query-options/continue.options";
import {MediaTypeIcon, MediaTypeText} from "@/client/components/media/base/MediaTypeIndicator";


export const ContinueTable = ({ items, readOnly = false }: { items: ContinueItem[]; readOnly?: boolean }) => {
    const columns: ColumnDef<typeof mediaTableFeatures, ContinueItem>[] = [
        {
            id: "name",
            header: "Name",
            cell: ({ row: { original } }) => (
                <Link to="/details/$mediaType/$mediaId" params={{ mediaType: original.mediaType, mediaId: original.mediaId }}>
                    {original.mediaName}
                </Link>
            ),
        },
        {
            id: "mediaType",
            header: "Media type",
            cell: ({ row: { original } }) => (
                <div className="flex items-center gap-2">
                    <MediaTypeIcon mediaType={original.mediaType}/>
                    <MediaTypeText mediaType={original.mediaType}/>
                </div>
            ),
        },
        {
            id: "progress",
            header: "Progress",
            cell: ({ row: { original } }) => (
                <div className="flex flex-wrap items-center gap-2" aria-live="polite">
                    <span className="tabular-nums">
                        {getMediaConfig(original.mediaType).continue.getProgress(original).label}
                    </span>
                    {getMediaDefinition(original.mediaType).continue.getUpdate(original)?.type === UpdateType.STATUS &&
                        <Badge variant="secondary">
                            Mark complete
                        </Badge>
                    }
                </div>
            ),
        },
        {
            id: "lastUpdated",
            header: "Last updated",
            cell: ({ row: { original } }) => formatDateTime(original.lastUpdated ?? original.addedAt),
        },
    ];

    if (!readOnly) {
        columns.push({
            id: "actions",
            header: "Update progress",
            cell: ({ row: { original } }) => <ContinueAction item={original} showLabel/>,
        });
    }

    const table = useTable({
        columns,
        data: items,
        getRowId: toItemKey,
        features: mediaTableFeatures,
    });

    return (
        <DataTable
            table={table}
            ariaLabel="Continue titles"
        />
    );
};
