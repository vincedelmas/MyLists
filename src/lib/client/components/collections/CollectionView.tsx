import type {ReactNode} from "react";
import {List, ListOrdered} from "lucide-react";
import type {MediaType} from "@/lib/utils/enums";
import {Badge} from "@/lib/client/components/ui/badge";
import {Button} from "@/lib/client/components/ui/button";
import {getMediaSortOptions} from "@/lib/utils/media/sorting";
import {Pagination} from "@/lib/client/components/general/Pagination";
import {useSearchNavigate} from "@/lib/client/hooks/use-search-navigate";
import type {MediaBrowseFilters} from "@/lib/schemas/media-browse.schema";
import {stripPersonalScopedFilters} from "@/lib/schemas/media-filters.schema";
import {MediaTypeBadges} from "@/lib/client/components/lists/MediaTypeBadges";
import {useQuery, type QueryKey, type UseQueryOptions} from "@tanstack/react-query";
import {CollectionResults} from "@/lib/client/components/collections/CollectionResults";
import {BrowseAppliedFilters} from "@/lib/client/components/media/browse/AppliedFilters";
import {MediaBrowseToolbar} from "@/lib/client/components/media/browse/MediaBrowseToolbar";
import type {BrowseFilterOptions, MediaFilterSearchSource} from "@/lib/types/media-list.types";
import {MediaBrowseFilterMenu, useBrowseFilters} from "@/lib/client/components/media/browse/MediaBrowseFilterMenu";
import {Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle} from "@/lib/client/components/ui/empty";
import {
    createToolbarMediaTypeSelect,
    createToolbarStatusSelect,
    getAvailableMediaStatuses,
    MEDIA_BROWSE_LIBRARY_OPTIONS,
} from "@/lib/client/components/media/browse/media-browse.config";
import {
    CLEARED_PERSONAL_COMMON_FILTERS,
    EMPTY_ADVANCED_FILTERS,
    pruneFiltersForMediaTypes,
    type MediaBrowseFilterKey,
    type MediaBrowseFilterScope,
} from "@/lib/client/components/media/browse/media-filter.utils";


type CollectionBrowseFilters = Omit<MediaBrowseFilters, "sorting"> & { sorting?: string };


interface CollectionViewItem {
    mediaId: number;
    mediaName: string;
    mediaCover: string;
    orderIndex: number;
    mediaType: MediaType;
    inUserList?: boolean;
    annotation?: string | null;
    releaseDate?: string | null;
}


interface CollectionViewProps<TQueryKey extends QueryKey> {
    isGrid: boolean;
    header: ReactNode;
    readOnly?: boolean;
    isConnected: boolean;
    trailing?: ReactNode;
    children?: ReactNode;
    metaBadges?: ReactNode;
    metaActions?: ReactNode;
    onToggleGrid: () => void;
    onEdited?: () => Promise<void>;
    onPageChange: (page: number) => void;
    filters: CollectionBrowseFilters;
    activeMediaTypes?: readonly MediaType[];
    searchSource: MediaFilterSearchSource;
    filterOptionsQuery: UseQueryOptions<BrowseFilterOptions, Error, BrowseFilterOptions, TQueryKey>;
    collection: {
        title: string;
        ordered: boolean;
        itemsCount: number;
        mediaTypes: MediaType[];
        description: string | null;
    };
    results: {
        page: number;
        pages: number;
        total: number;
        items: CollectionViewItem[];
    };
}


export const CollectionView = <TQueryKey extends QueryKey>(props: CollectionViewProps<TQueryKey>) => {
    const {
        isGrid, header, readOnly = false, isConnected, trailing, children, metaBadges,
        metaActions, onToggleGrid, onEdited, onPageChange, filters, activeMediaTypes,
        searchSource, filterOptionsQuery, collection, results,
    } = props;

    const { sorting, ...browseInputFilters } = filters;
    const searchInput = useSearchNavigate(filters, { resetScroll: false });

    const CollectionTypeIcon = collection.ordered ? ListOrdered : List;
    const availableMediaTypes = collection.mediaTypes;
    const selectedMediaTypes = browseInputFilters.mediaType
        ? availableMediaTypes.filter(type => type === browseInputFilters.mediaType)
        : availableMediaTypes;

    const personal = !readOnly && isConnected && browseInputFilters.library !== "out";
    const showTrackingControls = !readOnly && isConnected && browseInputFilters.library === "in";

    const browse = useBrowseFilters({
        personal,
        allowHideCommon: false,
        filters: browseInputFilters,
        scopeTypes: selectedMediaTypes,
        includeStatus: !readOnly && !showTrackingControls,
    });

    const filterOptions = useQuery({
        ...filterOptionsQuery,
        enabled: browse.open && selectedMediaTypes.length > 0,
    });

    const availableStatuses = getAvailableMediaStatuses(selectedMediaTypes);
    const sortingOptions = getMediaSortOptions(selectedMediaTypes, showTrackingControls);
    const effectiveSorting = sortingOptions.find(option => option.value === sorting)?.value ?? ("default" as const);

    const handleFilterChange = (patch: Partial<CollectionBrowseFilters>) => {
        return searchInput.updateFilters({ ...patch, page: 1 });
    };

    const handleLibraryChange = (library: string) => {
        const availableSorting = getMediaSortOptions(selectedMediaTypes, isConnected && library === "in");

        void handleFilterChange({
            ...(library === "out" && {
                ...CLEARED_PERSONAL_COMMON_FILTERS,
                mediaFilters: stripPersonalScopedFilters(browseInputFilters.mediaFilters),
            }),
            library: library === "all" ? undefined : library as MediaBrowseFilters["library"],
            sorting: sorting === "default" || availableSorting.some(option => option.value === sorting)
                ? sorting
                : undefined,
        });
    };

    const handleRemoveFilter = (key: MediaBrowseFilterKey, scope?: MediaBrowseFilterScope) => {
        if (key === "library") {
            handleLibraryChange("all");
            return;
        }

        const { hideCommon: _hideCommon, library: _library, ...patch } = browse.removeFilter(key, scope);
        void handleFilterChange({ ...patch, ...(key === "mediaType" && { sorting: undefined }) });
    };

    const handleResetFilters = () => {
        const { hideCommon: _hideCommon, ...browseReset } = EMPTY_ADVANCED_FILTERS;
        void handleFilterChange({
            ...browseReset,
            search: undefined,
            sorting: undefined,
            mediaType: undefined,
            ...(!readOnly && { library: undefined }),
        });
    };

    const filterControl = selectedMediaTypes.length > 0 ? (
        <MediaBrowseFilterMenu
            open={browse.open}
            personal={personal}
            searchSource={searchSource}
            showActivityFilter={!readOnly}
            onApply={handleFilterChange}
            onOpenChange={browse.setOpen}
            filters={browse.scopedFilters}
            error={filterOptions.error}
            activeCount={browse.activeCount}
            isPending={filterOptions.isPending}
            onRetry={() => void filterOptions.refetch()}
            options={{ mediaFilters: {}, ...filterOptions.data, mediaTypes: selectedMediaTypes }}
        />
    ) : undefined;

    return (
        <div className="mb-8 flex min-w-0 flex-col pt-8">
            {header}

            <div className="flex flex-col gap-4 pb-5 pt-4">
                <MediaBrowseToolbar
                    isGrid={isGrid}
                    trailing={trailing}
                    onGridClick={onToggleGrid}
                    filterControl={filterControl}
                    search={searchInput.localSearch}
                    searchLabel="Search this collection"
                    searchPlaceholder="Search this collection..."
                    onSearchChange={searchInput.handleInputChange}
                    selects={[
                        ...(availableMediaTypes.length > 1 || browseInputFilters.mediaType !== undefined ? [
                            createToolbarMediaTypeSelect(availableMediaTypes, browseInputFilters.mediaType, nextMediaType => {
                                void handleFilterChange({
                                    sorting: undefined,
                                    mediaType: nextMediaType,
                                    ...pruneFiltersForMediaTypes(browseInputFilters, nextMediaType ? [nextMediaType] : undefined),
                                });
                            }),
                        ] : []),
                        ...(!readOnly && isConnected ? [{
                            key: "library",
                            label: "Filter by library",
                            onChange: handleLibraryChange,
                            value: browseInputFilters.library ?? "all",
                            items: MEDIA_BROWSE_LIBRARY_OPTIONS,
                        }] : []),
                        ...(showTrackingControls ? [
                            createToolbarStatusSelect(availableStatuses, browseInputFilters.status, status => void handleFilterChange({ status })),
                        ] : []),
                        {
                            key: "sorting",
                            value: effectiveSorting,
                            label: "Sort collection titles",
                            onChange: next => handleFilterChange({ sorting: next }),
                            items: [{ value: "default", label: "Collection order" }, ...sortingOptions],
                        },
                    ]}
                />

                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                        <MediaTypeBadges mediaTypes={collection.mediaTypes}/>
                        <Badge variant="outline">
                            {collection.ordered
                                ? <><ListOrdered className="size-3"/> Ranked</>
                                : <><List className="size-3"/> Unranked</>
                            }
                        </Badge>
                        {metaBadges}
                    </div>
                    {metaActions}
                </div>

                {collection.description &&
                    <p className="w-full whitespace-pre-line rounded-r-lg border-l-2 border-brand/30 bg-muted/30 px-4 py-3 text-sm leading-relaxed text-muted-foreground">
                        {collection.description}
                    </p>
                }

                <BrowseAppliedFilters
                    total={results.total}
                    totalPages={results.pages}
                    onReset={handleResetFilters}
                    onRemove={handleRemoveFilter}
                    filters={{ ...browse.scopedFilters, sorting: effectiveSorting }}
                    singleMediaType={selectedMediaTypes.length === 1 ? selectedMediaTypes[0] : undefined}
                />
            </div>

            {results.items.length === 0 ?
                <Empty className="border py-16">
                    <EmptyHeader>
                        <EmptyMedia variant="icon">
                            <CollectionTypeIcon/>
                        </EmptyMedia>
                        <EmptyTitle>
                            {results.total > 0
                                ? "There are no titles on this page"
                                : collection.itemsCount === 0
                                    ? "This collection is empty"
                                    : "No matching titles"
                            }
                        </EmptyTitle>
                        <EmptyDescription>
                            {results.total > 0
                                ? "Go back to the first page to see the titles in this collection."
                                : collection.itemsCount === 0
                                    ? "This collection does not have any media yet."
                                    : "No titles match these filters."
                            }
                        </EmptyDescription>
                    </EmptyHeader>
                    {results.total > 0 &&
                        <EmptyContent>
                            <Button variant="outline" onClick={() => onPageChange(1)}>
                                Go to first page
                            </Button>
                        </EmptyContent>
                    }
                </Empty>
                :
                <CollectionResults
                    onEdited={onEdited}
                    isConnected={!readOnly && isConnected}
                    display={isGrid ? "grid" : "table"}
                    activeMediaTypes={activeMediaTypes}
                    items={results.items.map(item => ({
                        ...item,
                        imageCover: item.mediaCover,
                        rank: collection.ordered ? item.orderIndex : undefined,
                    }))}
                />
            }

            <Pagination
                currentPage={results.page}
                totalPages={results.pages}
                onChangePage={onPageChange}
            />

            {children}
        </div>
    );
};
