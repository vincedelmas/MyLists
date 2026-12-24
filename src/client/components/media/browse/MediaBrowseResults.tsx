import {Link} from "@tanstack/react-router";
import type {MediaType} from "@/shared/utils/enums";
import {toItemKey} from "@/shared/utils/media/item-key";
import {formatDate} from "@/shared/utils/formatting/date";
import {useTable, type ColumnDef} from "@tanstack/react-table";
import {DataTable} from "@/client/components/general/DataTable";
import {MediaListGrid} from "@/client/components/media/base/MediaListGrid";
import {MediaReleaseDate} from "@/client/components/media/base/MediaReleaseDate";
import {mediaTableFeatures} from "@/client/components/media/media-table-features";
import {MediaListIndicator} from "@/client/components/media/base/MediaListIndicator";
import {MediaCard, MediaCardDetails, MediaCardFooter, MediaCardMeta, MediaCardTitle} from "@/client/components/media/base/MediaCard";


interface MediaBrowseItem {
    title: string;
    mediaId: number;
    inUserList: boolean;
    mediaType: MediaType;
    imageCover: string | null;
    releaseDate: string | null;
}


interface MediaBrowseResultsProps {
    showMembership?: boolean;
    items: MediaBrowseItem[];
    display: "grid" | "table";
}


export const MediaBrowseResults = ({ items, display, showMembership = false }: MediaBrowseResultsProps) => {
    if (display === "table") {
        return (
            <MediaBrowseTable
                items={items}
                showMembership={showMembership}
            />
        );
    }

    return (
        <MediaListGrid>
            {items.map(item =>
                <MediaCard
                    key={toItemKey(item)}
                    mediaType={item.mediaType}
                    item={{ mediaId: item.mediaId, mediaName: item.title, imageCover: item.imageCover ?? undefined }}
                >
                    <MediaCardFooter>
                        <MediaCardTitle title={item.title} className="flex items-center gap-1.5 tracking-tight">
                            <span className="truncate">
                                {item.title}
                            </span>
                            {item.inUserList &&
                                <MediaListIndicator
                                    presentation="icon"
                                    className="ml-auto"
                                    mediaName={item.title}
                                />
                            }
                        </MediaCardTitle>
                        <MediaCardMeta>
                            <MediaCardDetails>
                                <MediaReleaseDate
                                    date={item.releaseDate}
                                />
                            </MediaCardDetails>
                        </MediaCardMeta>
                    </MediaCardFooter>
                </MediaCard>
            )}
        </MediaListGrid>
    );
};


const MediaBrowseTable = ({ items, showMembership }: Omit<MediaBrowseResultsProps, "display">) => {
    const columns: ColumnDef<typeof mediaTableFeatures, MediaBrowseItem>[] = [
        {
            id: "name",
            header: "Name",
            cell: ({ row: { original } }) => (
                <Link to="/details/$mediaType/$mediaId" params={{ mediaType: original.mediaType, mediaId: original.mediaId }}>
                    {original.title}
                </Link>
            ),
        },
        {
            id: "releaseDate",
            header: "Released",
            cell: ({ row: { original } }) => formatDate(original.releaseDate),
        },
    ];

    if (showMembership) {
        columns.push({
            id: "inUserList",
            header: "In your list",
            cell: ({ row: { original } }) => original.inUserList ? "Yes" : "No",
        });
    }

    const table = useTable({
        data: items,
        columns,
        features: mediaTableFeatures,
        getRowId: toItemKey,
    });

    return <DataTable table={table} ariaLabel="Media results" className="min-w-0"/>;
};
