import type {ReactNode} from "react";
import {Layers3} from "lucide-react";
import type {MediaType} from "@/lib/utils/enums";
import {Button} from "@/lib/client/components/ui/button";
import {getMediaSortOptions} from "@/lib/utils/media/sorting";
import {Pagination} from "@/lib/client/components/general/Pagination";
import {useSearchNavigate} from "@/lib/client/hooks/use-search-navigate";
import {ALL_MEDIA_TYPES} from "@/lib/media-definitions/definition.registry";
import {MediaListResults} from "@/lib/client/components/media/base/MediaListResults";
import {BrowseAppliedFilters} from "@/lib/client/components/media/browse/AppliedFilters";
import {DynamicListBadges} from "@/lib/client/components/dynamic-lists/DynamicListBadges";
import {MediaBrowseToolbar} from "@/lib/client/components/media/browse/MediaBrowseToolbar";
import type {BrowseFilterOptions, MediaFilterSearchSource} from "@/lib/types/media-list.types";
import type {DynamicListRuntimeFilters, DynamicListSpec} from "@/lib/schemas/dynamic-lists.schema";
import {useQuery, useQueryClient, type QueryKey, type UseQueryOptions} from "@tanstack/react-query";
import type {dynamicListOptions} from "@/lib/client/react-query/query-options/dynamic-lists.options";
import {MediaBrowseFilterMenu, useBrowseFilters} from "@/lib/client/components/media/browse/MediaBrowseFilterMenu";
import {Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle} from "@/lib/client/components/ui/empty";
import {createToolbarMediaTypeSelect, createToolbarStatusSelect, getAvailableMediaStatuses} from "@/lib/client/components/media/browse/media-browse.config";
import {
    EMPTY_ADVANCED_FILTERS,
    pruneFiltersForMediaTypes,
    type MediaBrowseFilterKey,
    type MediaBrowseFilterScope,
} from "@/lib/client/components/media/browse/media-filter.utils";


type DynamicResults = Awaited<ReturnType<NonNullable<ReturnType<typeof dynamicListOptions>["queryFn"]>>>["results"];


interface DynamicListViewProps<TQueryKey extends QueryKey> {
    page: number;
    isGrid: boolean;
    isOwner: boolean;
    header: ReactNode;
    trailing?: ReactNode;
    children?: ReactNode;
    emptyAction?: ReactNode;
    results: DynamicResults;
    allowHideCommon: boolean;
    emptyDescription: string;
    onToggleGrid: () => void;
    filters: DynamicListRuntimeFilters;
    onPageChange: (page: number) => void;
    searchSource: MediaFilterSearchSource;
    activeMediaTypes: readonly MediaType[];
    view: { spec: DynamicListSpec; tagNames: Record<number, string> };
    filterOptionsQuery: UseQueryOptions<BrowseFilterOptions, Error, BrowseFilterOptions, TQueryKey>;
}


export const DynamicListView = <TQueryKey extends QueryKey>(props: DynamicListViewProps<TQueryKey>) => {
    const {
        page, isGrid, isOwner, header, trailing, children, emptyAction, allowHideCommon, emptyDescription,
        onToggleGrid, onPageChange, results, filters, activeMediaTypes, searchSource, view, filterOptionsQuery,
    } = props;

    const queryClient = useQueryClient();
    const searchInput = useSearchNavigate({ ...filters, page }, { resetScroll: false });

    const mediaTypes = results.mediaTypes;
    const filterMediaTypes = filters.mediaType
        ? results.mediaTypes.filter(type => type === filters.mediaType)
        : results.mediaTypes;

    const canFilter = filterMediaTypes.length > 0;
    const browse = useBrowseFilters({ filters, allowHideCommon, scopeTypes: filterMediaTypes });

    const filterOptions = useQuery({ ...filterOptionsQuery, enabled: browse.open && canFilter });
    const declaredMediaTypes = view.spec.mediaTypes === "all" ? ALL_MEDIA_TYPES : view.spec.mediaTypes;

    const sortScope = mediaTypes.length ? mediaTypes : declaredMediaTypes;
    const sortMediaTypes = filters.mediaType && declaredMediaTypes.includes(filters.mediaType)
        ? [filters.mediaType]
        : sortScope;

    const availableStatuses = getAvailableMediaStatuses(sortMediaTypes);

    const sortingOptions = [
        { value: "default", label: "Saved order" },
        ...getMediaSortOptions(sortMediaTypes, true),
    ];

    const sortLabel = results.sorting !== "default"
        ? sortingOptions.find(option => option.value === results.sorting)?.label
        : undefined;

    const handleFiltersChange = (next: Partial<DynamicListRuntimeFilters>) => {
        const shouldResetSort = "mediaType" in next && filters.sorting && filters.sorting !== "default"
            && !getMediaSortOptions(next.mediaType && mediaTypes.includes(next.mediaType) ? [next.mediaType] : sortScope, true)
                .some(option => option.value === filters.sorting);

        const patch = shouldResetSort ? { ...next, sorting: undefined } : next;
        return searchInput.updateFilters({ ...patch, page: 1 });
    };

    const handleFiltersReset = () => {
        void searchInput.updateFilters({
            ...EMPTY_ADVANCED_FILTERS,
            page: 1,
            search: undefined,
            sorting: undefined,
            mediaType: undefined,
        });
    };

    const handleFilterRemove = (key: MediaBrowseFilterKey, scope?: MediaBrowseFilterScope) => {
        const { library: _library, ...patch } = browse.removeFilter(key, scope);
        void handleFiltersChange(patch);
    };

    const filterControl = canFilter ? (
        <MediaBrowseFilterMenu
            personal={true}
            open={browse.open}
            searchSource={searchSource}
            onOpenChange={browse.setOpen}
            filters={browse.scopedFilters}
            onApply={handleFiltersChange}
            error={filterOptions.error}
            activeCount={browse.activeCount}
            allowHideCommon={allowHideCommon}
            isPending={filterOptions.isPending}
            onRetry={() => void filterOptions.refetch()}
            options={{ mediaFilters: {}, ...filterOptions.data, mediaTypes: filterMediaTypes }}
        />
    ) : undefined;

    return (
        <div className="flex min-w-0 flex-col gap-6 pt-8 pb-12">
            {header}

            <section className="flex min-w-0 flex-col gap-4 -mt-2" aria-label="Browse this dynamic list">
                <MediaBrowseToolbar
                    isGrid={isGrid}
                    trailing={trailing}
                    onGridClick={onToggleGrid}
                    filterControl={filterControl}
                    search={searchInput.localSearch}
                    searchLabel="Search this dynamic list"
                    searchPlaceholder="Search within this list..."
                    onSearchChange={searchInput.handleInputChange}
                    selects={[
                        ...(mediaTypes.length > 1 || filters.mediaType !== undefined ? [
                            createToolbarMediaTypeSelect(mediaTypes, filters.mediaType, nextMediaType => {
                                void handleFiltersChange({
                                    mediaType: nextMediaType,
                                    ...pruneFiltersForMediaTypes(filters, nextMediaType ? [nextMediaType] : undefined),
                                });
                            }),
                        ] : []),
                        createToolbarStatusSelect(availableStatuses, filters.status, status => void handleFiltersChange({ status })),
                        {
                            key: "sorting",
                            label: "Sort media",
                            items: sortingOptions,
                            value: results.sorting,
                            onChange: value => handleFiltersChange({
                                sorting: value === "default" ? undefined : value as DynamicListRuntimeFilters["sorting"],
                            }),
                        },
                    ]}
                />

                <DynamicListBadges
                    spec={view.spec}
                    sortLabel={sortLabel}
                    tagNames={view.tagNames}
                    activeMediaTypes={activeMediaTypes}
                />

                <BrowseAppliedFilters
                    total={results.total}
                    totalPages={results.pages}
                    onReset={handleFiltersReset}
                    onRemove={handleFilterRemove}
                    filters={{ ...browse.scopedFilters, page, sorting: results.sorting }}
                    singleMediaType={filterMediaTypes.length === 1 ? filterMediaTypes[0] : undefined}
                />
            </section>

            {results.items.length > 0 ?
                <MediaListResults
                    isCurrent={isOwner}
                    showMediaType={true}
                    items={results.items}
                    isConnected={isOwner}
                    display={isGrid ? "grid" : "table"}
                    onEdited={() => queryClient.invalidateQueries({ queryKey: ["dynamic-lists"] })}
                />
                :
                <Empty className="border py-16">
                    <EmptyHeader>
                        <EmptyMedia variant="icon">
                            <Layers3/>
                        </EmptyMedia>
                        <EmptyTitle>
                            {results.total > 0 ? "There are no titles on this page" : "Nothing matches just yet"}
                        </EmptyTitle>
                        <EmptyDescription>
                            {results.total > 0
                                ? "Go back to the first page to see the current matches."
                                : emptyDescription
                            }
                        </EmptyDescription>
                    </EmptyHeader>

                    {(results.total > 0 || emptyAction) &&
                        <EmptyContent>
                            {results.total > 0 ?
                                <Button variant="outline" onClick={() => onPageChange(1)}>
                                    Go to first page
                                </Button>
                                : emptyAction
                            }
                        </EmptyContent>
                    }
                </Empty>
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
