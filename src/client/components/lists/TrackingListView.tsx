import type {ReactNode} from "react";
import {Layers3} from "lucide-react";
import type {MediaType} from "@/shared/utils/enums";
import {capitalize} from "@/shared/utils/formatting/text";
import {Button} from "@/client/components/ui/button";
import {Header} from "@/client/components/media/base/Header";
import type {MediaListArgs} from "@/shared/schemas/media-lists.schema";
import {Pagination} from "@/client/components/general/Pagination";
import {useSearchNavigate} from "@/client/hooks/use-search-navigate";
import {MediaListResults} from "@/client/components/media/base/MediaListResults";
import {getMediaDefinition} from "@/shared/media-definitions/definition.registry";
import type {ListPagination, UserMediaItem} from "@/client/rpc/types";
import {useQuery, type QueryKey, type UseQueryOptions} from "@tanstack/react-query";
import {BrowseAppliedFilters} from "@/client/components/media/browse/AppliedFilters";
import type {BrowseFilterOptions, MediaFilterSearchSource} from "@/shared/types/media-list.types";
import {EMPTY_ADVANCED_FILTERS} from "@/client/components/media/browse/media-filter.utils";
import {MediaBrowseFilterMenu, useBrowseFilters} from "@/client/components/media/browse/MediaBrowseFilterMenu";
import {Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle} from "@/client/components/ui/empty";


interface TrackingListViewProps<TQueryKey extends QueryKey, TError extends Error = Error> {
    isGrid: boolean;
    header: ReactNode;
    isCurrent: boolean;
    trailing?: ReactNode;
    children?: ReactNode;
    mediaType: MediaType;
    isConnected: boolean;
    filters: MediaListArgs;
    allowHideCommon: boolean;
    onToggleGrid: () => void;
    searchSource: MediaFilterSearchSource;
    filterOptionsQuery: UseQueryOptions<BrowseFilterOptions, TError, BrowseFilterOptions, TQueryKey>;
    results: {
        items: UserMediaItem[];
        pagination: ListPagination;
    };
}


export const TrackingListView = <TQueryKey extends QueryKey, TError extends Error = Error>(props: TrackingListViewProps<TQueryKey, TError>) => {
    const {
        header, trailing, children, mediaType, isGrid, isCurrent, isConnected,
        allowHideCommon, filters, results, filterOptionsQuery, searchSource, onToggleGrid,
    } = props;

    const searchInput = useSearchNavigate(filters, { resetScroll: false });
    const definition = getMediaDefinition(mediaType);

    const browse = useBrowseFilters({
        filters,
        allowHideCommon,
        scopeTypes: [mediaType],
    });

    const filterOptions = useQuery({
        ...filterOptionsQuery,
        enabled: browse.open,
    });

    const handleFilterChange = (patch: Partial<MediaListArgs>) => {
        return searchInput.updateFilters({ ...patch, page: patch.page ?? 1 });
    };

    const handleResetFilters = () => {
        void handleFilterChange({ ...EMPTY_ADVANCED_FILTERS, search: undefined, sorting: undefined });
    };

    const hasCustomSort = results.pagination.sorting !== definition.sorting.default;
    const hasFilters = browse.activeCount > 0 || Boolean(filters.search?.trim()) || Boolean(filters.status?.length);

    const filterControl = (
        <MediaBrowseFilterMenu
            personal={true}
            open={browse.open}
            searchSource={searchSource}
            error={filterOptions.error}
            onOpenChange={browse.setOpen}
            filters={browse.scopedFilters}
            activeCount={browse.activeCount}
            allowHideCommon={allowHideCommon}
            isPending={filterOptions.isPending}
            onApply={patch => handleFilterChange(patch)}
            onRetry={() => void filterOptions.refetch()}
            options={{ mediaFilters: {}, ...filterOptions.data, mediaTypes: [mediaType] }}
        />
    );

    return (
        <div className="mb-8 flex min-w-0 flex-col gap-4 pt-8">
            {header}

            <Header
                isGrid={isGrid}
                trailing={trailing}
                mediaType={mediaType}
                status={filters.status}
                onGridClick={onToggleGrid}
                filterControl={filterControl}
                pagination={results.pagination}
                search={searchInput.localSearch}
                onSearchChange={searchInput.handleInputChange}
                onStatusChange={({ status }) => void handleFilterChange({ status })}
                onSortChange={({ sorting }) => void handleFilterChange({
                    sorting: sorting === definition.sorting.default ? undefined : sorting,
                })}
            />

            <BrowseAppliedFilters
                singleMediaType={mediaType}
                onReset={handleResetFilters}
                hasCustomSort={hasCustomSort}
                filters={browse.scopedFilters}
                itemLabel={capitalize(mediaType)}
                total={results.pagination.totalItems}
                totalPages={results.pagination.totalPages}
                onRemove={({ library: _lib, mediaType: _mt, ...patch }) => void handleFilterChange(patch)}
            />

            {results.items.length === 0 ?
                <Empty className="border py-16">
                    <EmptyHeader>
                        <EmptyMedia variant="icon">
                            <Layers3/>
                        </EmptyMedia>
                        <EmptyTitle>
                            {results.pagination.totalItems > 0 ? "There are no titles on this page" : "No titles found"}
                        </EmptyTitle>
                        <EmptyDescription>
                            {results.pagination.totalItems > 0
                                ? "Go back to the first page to see the titles in this list."
                                : hasFilters
                                    ? "No titles match these filters."
                                    : "No titles in this list yet."
                            }
                        </EmptyDescription>
                    </EmptyHeader>
                    {results.pagination.totalItems > 0 &&
                        <EmptyContent>
                            <Button variant="outline" onClick={() => void handleFilterChange({ page: 1 })}>
                                Go to first page
                            </Button>
                        </EmptyContent>
                    }
                </Empty>
                :
                <div className="animate-in fade-in duration-500">
                    <MediaListResults
                        isCurrent={isCurrent}
                        isConnected={isConnected}
                        display={isGrid ? "grid" : "table"}
                        items={results.items.map(item => ({ ...item, mediaType }))}
                    />
                </div>
            }

            <div className="mt-8">
                <Pagination
                    currentPage={results.pagination.page}
                    totalPages={results.pagination.totalPages}
                    onChangePage={page => void handleFilterChange({ page })}
                />
            </div>

            {children}
        </div>
    );
};
