import {Link} from "@tanstack/react-router";
import {useState, type ReactNode} from "react";
import {formatRating} from "@/lib/client/ratings";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {CircleCheck, Settings2} from "lucide-react";
import {toItemKey} from "@/lib/utils/media/item-key";
import {Button} from "@/lib/client/components/ui/button";
import {canShowProgress} from "@/lib/utils/media/status";
import {DEFAULT_DASH_FALLBACK} from "@/lib/utils/constants";
import {useTable, type ColumnDef} from "@tanstack/react-table";
import type {UserMediaItem} from "@/lib/types/query.options.types";
import {DataTable} from "@/lib/client/components/general/DataTable";
import {mediaConfig} from "@/lib/client/components/media/media-config";
import {resolveMediaTypeActive} from "@/lib/utils/media/list-activation";
import {getMediaDefinition} from "@/lib/media-definitions/definition.registry";
import {QuickAddMedia} from "@/lib/client/components/media/base/QuickAddMedia";
import {DisplayRating} from "@/lib/client/components/media/base/DisplayRating";
import {DisplayComment} from "@/lib/client/components/media/base/DisplayComment";
import {DisplayFavorite} from "@/lib/client/components/media/base/DisplayFavorite";
import {DisplayRedoValue} from "@/lib/client/components/media/base/DisplayRedoValue";
import {mediaTableFeatures} from "@/lib/client/components/media/media-table-features";
import {UserMediaEditDialog} from "@/lib/client/components/media/base/UserMediaEditDialog";
import {MediaTypeIcon, MediaTypeText} from "@/lib/client/components/media/base/MediaTypeIndicator";
import type {MediaListResultItem, MediaListResultsProps} from "@/lib/client/components/media/base/MediaListResults";


const columnWidths: Record<string, string> = {
    actions: "80px",
    information: "250px",
};


const renderProgressCell = (item: MediaListResultItem) => {
    if (!canShowProgress(item.status)) return DEFAULT_DASH_FALLBACK;
    const render = mediaConfig[item.mediaType].renderProgress as ((item: UserMediaItem) => ReactNode) | null;
    return render?.(item) ?? DEFAULT_DASH_FALLBACK;
};


export const MediaListResultsTable = ({ items, isCurrent, isConnected, onEdited }: Omit<MediaListResultsProps, "display" | "showMediaType">) => {
    const { currentUser } = useAuth();
    const [editingItem, setEditingItem] = useState<MediaListResultItem | null>(null);

    const mediaTypes = [...new Set(items.map(item => item.mediaType))];
    const showProgress = mediaTypes.some(type => mediaConfig[type].renderProgress !== null);

    const isActiveFor = (item: MediaListResultItem) => {
        return isCurrent || resolveMediaTypeActive(currentUser?.settings, item.mediaType);
    }

    const columns: ColumnDef<typeof mediaTableFeatures, MediaListResultItem>[] = [
        {
            id: "name",
            header: "Name",
            cell: ({ row: { original } }) => (
                <Link to="/details/$mediaType/$mediaId" params={{ mediaType: original.mediaType, mediaId: original.mediaId }}>
                    <div className="flex items-center gap-3">
                        {original.mediaName}
                        {isConnected && !isCurrent && isActiveFor(original) && original.common &&
                            <CircleCheck className="size-4 text-success"/>
                        }
                    </div>
                </Link>
            ),
        },
        ...(mediaTypes.length > 1 ? [{
            id: "mediaType",
            header: "Media type",
            cell: ({ row: { original } }) => (
                <div className="flex items-center gap-2">
                    <MediaTypeIcon mediaType={original.mediaType}/>
                    <MediaTypeText mediaType={original.mediaType}/>
                </div>
            ),
        } satisfies ColumnDef<typeof mediaTableFeatures, MediaListResultItem>] : []),
        {
            header: "Status",
            accessorKey: "status",
        },
        ...(showProgress ? [{
            id: "progress",
            header: "Progress",
            cell: ({ row: { original } }) => renderProgressCell(original),
        } satisfies ColumnDef<typeof mediaTableFeatures, MediaListResultItem>] : []),
        {
            id: "information",
            header: "Information",
            cell: ({ row: { original } }) => {
                const config = mediaConfig[original.mediaType];
                const rating = original.rating !== null ? formatRating(original.ratingSystem, original.rating, true) : null;

                return (
                    <div className="flex items-center gap-3">
                        {original.rating !== null && (config.renderRating ?
                                config.renderRating({
                                    value: original.rating,
                                    userId: original.userId,
                                    mediaId: original.mediaId,
                                    ratingSystem: original.ratingSystem,
                                })
                                : rating && <DisplayRating rating={rating}/>
                        )}

                        {original.favorite &&
                            <DisplayFavorite size={16} isFavorite={original.favorite}/>
                        }

                        {original.comment &&
                            <DisplayComment content={original.comment}/>
                        }

                        {"redo" in original && original.redo > 0 && (config.renderRedo ?
                                config.renderRedo({
                                    value: original.redo,
                                    userId: original.userId,
                                    mediaId: original.mediaId,
                                    ratingSystem: original.ratingSystem,
                                })
                                :
                                <DisplayRedoValue redoValue={original.redo}/>
                        )}
                    </div>
                );
            },
        },
        ...(isConnected ? [{
            id: "actions",
            cell: ({ row: { original } }) => {
                if (isCurrent) {
                    return (
                        <Button
                            size="bare"
                            type="button"
                            variant="ghost"
                            aria-label={`Edit ${original.mediaName}`}
                            onClick={() => setEditingItem(original)}
                            className="flex w-full items-center justify-center"
                        >
                            <Settings2 className="size-4 opacity-70"/>
                        </Button>
                    );
                }

                const active = isActiveFor(original);
                if (!active || !original.common) {
                    return (
                        <div className="flex items-center justify-center">
                            <QuickAddMedia
                                onAdded={onEdited}
                                isMediaTypeActive={active}
                                mediaId={original.mediaId}
                                mediaType={original.mediaType}
                                allStatuses={getMediaDefinition(original.mediaType).statuses}
                            />
                        </div>
                    );
                }

                return null;
            },
        } satisfies ColumnDef<typeof mediaTableFeatures, MediaListResultItem>] : []),
    ];

    const table = useTable({
        columns,
        data: items,
        getRowId: toItemKey,
        features: mediaTableFeatures,
    });

    return (
        <>
            <DataTable
                table={table}
                ariaLabel="Media results"
                getCellStyle={(cell) => ({ width: columnWidths[cell.column.id] ?? "auto" })}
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
