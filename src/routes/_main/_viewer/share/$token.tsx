import {Badge} from "@/lib/client/components/ui/badge";
import {capitalize} from "@/lib/utils/formatting/text";
import {createFileRoute} from "@tanstack/react-router";
import {Button} from "@/lib/client/components/ui/button";
import {formatNumber} from "@/lib/utils/formatting/number";
import {parseRouteParams} from "@/lib/schemas/common.schema";
import {Layers3, Link2, List, ListOrdered} from "lucide-react";
import {Header} from "@/lib/client/components/media/base/Header";
import {useQuery, useSuspenseQuery} from "@tanstack/react-query";
import {PageHeader} from "@/lib/client/components/general/PageHeader";
import {Pagination} from "@/lib/client/components/general/Pagination";
import {MediaGrid} from "@/lib/client/components/media/base/MediaGrid";
import MediaTable from "@/lib/client/components/media/base/MediaTable";
import {useSearchNavigate} from "@/lib/client/hooks/use-search-navigate";
import {MediaTypeBadges} from "@/lib/client/components/lists/MediaTypeBadges";
import {getMediaSortLabel, getMediaSortOptions} from "@/lib/utils/media/sorting";
import {CollectionResults} from "@/lib/client/components/collections/CollectionResults";
import {BrowseAppliedFilters} from "@/lib/client/components/media/browse/AppliedFilters";
import {DynamicListBadges} from "@/lib/client/components/dynamic-lists/DynamicListBadges";
import {MediaBrowseToolbar} from "@/lib/client/components/media/browse/MediaBrowseToolbar";
import {DynamicListResults} from "@/lib/client/components/dynamic-lists/DynamicListResults";
import {ALL_MEDIA_TYPES, getMediaDefinition} from "@/lib/media-definitions/definition.registry";
import {MediaBrowseFilterMenu, useBrowseFilters} from "@/lib/client/components/media/browse/MediaBrowseFilterMenu";
import {sharedLinkTokenParamSchema, sharedListSearchSchema, SharedListSearch} from "@/lib/schemas/shared-links.schema";
import {Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle} from "@/lib/client/components/ui/empty";
import {sharedListFiltersOptions, sharedListOptions, SharedListData} from "@/lib/client/react-query/query-options/shared-links.options";
import {createToolbarMediaTypeSelect, createToolbarStatusSelect, getAvailableMediaStatuses} from "@/lib/client/components/media/browse/media-browse.config";
import {EMPTY_ADVANCED_FILTERS, pruneFiltersForMediaTypes, MediaBrowseFilterKey, MediaBrowseFilterScope} from "@/lib/client/components/media/browse/media-filter.utils";


const getSharedPageTitle = (data: SharedListData | undefined) => {
    if (!data) return "Shared list";
    if (data.kind === "tracking") return `${data.owner.username}'s ${capitalize(data.mediaType)}`;
    if (data.kind === "dynamic") return data.view.spec.title;

    return data.collection.title;
};


export const Route = createFileRoute("/_main/_viewer/share/$token")({
    params: parseRouteParams(sharedLinkTokenParamSchema),
    validateSearch: sharedListSearchSchema,
    loaderDeps: ({ search: { display: _display, ...filters } }) => ({ filters }),
    context: ({ params: { token }, deps: { filters } }) => ({
        sharedListQueryOptions: sharedListOptions(token, filters),
    }),
    loader: ({ context }) => {
        return context.queryClient.query({ ...context.sharedListQueryOptions, staleTime: "static" });
    },
    head: ({ loaderData }) => ({
        meta: [
            { name: "robots", content: "noindex, nofollow" },
            { name: "referrer", content: "no-referrer" },
            { title: `${getSharedPageTitle(loaderData)} - MyLists` },
        ],
    }),
    component: SharedListPage,
});


function SharedListPage() {
    const { token } = Route.useParams();
    const search = Route.useSearch();
    const { sharedListQueryOptions } = Route.useRouteContext();
    const data = useSuspenseQuery(sharedListQueryOptions).data;

    if (data.kind === "tracking") {
        return <SharedTrackingView token={token} search={search} data={data}/>;
    }

    if (data.kind === "dynamic") {
        return <SharedDynamicView token={token} search={search} data={data}/>;
    }

    return (
        <SharedCollectionView
            data={data}
            token={token}
            search={search}
        />
    );
}


function SharedTrackingView({ token, search, data }: { token: string; search: SharedListSearch; data: Extract<SharedListData, { kind: "tracking" }> }) {
    const navigate = Route.useNavigate();
    const { mediaType, owner, results } = data;
    const { display, mediaType: _ignoredMediaType, ...filters } = search;
    const searchInput = useSearchNavigate(search, { resetScroll: false });

    const definition = getMediaDefinition(mediaType);
    const { sorting: _labelSorting, ...browseInputFilters } = filters;

    const browse = useBrowseFilters({
        allowHideCommon: false,
        scopeTypes: [mediaType],
        filters: browseInputFilters,
    });

    const filterOptionsQuery = useQuery({
        ...sharedListFiltersOptions(token),
        enabled: browse.open,
    });

    const isGrid = display !== "table";
    const hasCustomSort = results.pagination.sorting !== getMediaSortLabel(definition, definition.sorting.default);

    const handleFilterChange = (patch: Partial<SharedListSearch>) => {
        return searchInput.updateFilters({ ...patch, page: patch.page ?? 1 });
    };

    const handleResetFilters = () => {
        void handleFilterChange({ ...EMPTY_ADVANCED_FILTERS, search: undefined, sorting: undefined });
    };

    const filterControl = (
        <MediaBrowseFilterMenu
            personal={true}
            open={browse.open}
            allowHideCommon={false}
            onOpenChange={browse.setOpen}
            filters={browse.scopedFilters}
            error={filterOptionsQuery.error}
            activeCount={browse.activeCount}
            searchSource={{ type: "shared", token }}
            isPending={filterOptionsQuery.isPending}
            onApply={patch => handleFilterChange(patch)}
            onRetry={() => void filterOptionsQuery.refetch()}
            options={{ mediaFilters: {}, ...filterOptionsQuery.data, mediaTypes: [mediaType] }}
        />
    );

    return (
        <div className="mb-8 flex min-w-0 flex-col gap-4 pt-8">
            <PageHeader
                eyebrowIcon={Link2}
                asideIcon={Layers3}
                asideLabel="In this list"
                eyebrow={`Shared list · by ${owner.username}`}
                title={`${owner.username}'s ${capitalize(mediaType)}`}
                asideValue={<>{formatNumber(results.pagination.totalItems)} media</>}
                description={`Read-only shared view of ${owner.username}'s ${mediaType} list, including ratings and progress.`}
            />

            <Header
                isGrid={isGrid}
                status={filters.status}
                filterControl={filterControl}
                pagination={results.pagination}
                search={searchInput.localSearch}
                allStatuses={definition.statuses}
                onSearchChange={searchInput.handleInputChange}
                onSortChange={({ sorting }) => void handleFilterChange({ sorting })}
                onStatusChange={({ status }) => void handleFilterChange({ status })}
                onGridClick={() => void navigate({ replace: true, search: prev => ({ ...prev, display: isGrid ? "table" : "grid" }) })}
            />

            <BrowseAppliedFilters
                singleMediaType={mediaType}
                onReset={handleResetFilters}
                hasCustomSort={hasCustomSort}
                filters={browse.scopedFilters}
                itemLabel={capitalize(mediaType)}
                total={results.pagination.totalItems}
                totalPages={results.pagination.totalPages}
                onRemove={(key, scope) => void handleFilterChange(browse.removeFilter(key, scope))}
            />

            {results.items.length === 0 ?
                <Empty className="border py-16">
                    <EmptyHeader>
                        <EmptyMedia variant="icon"><Layers3/></EmptyMedia>
                        <EmptyTitle>
                            {results.pagination.totalItems > 0 ? "There are no titles on this page" : "No titles found"}
                        </EmptyTitle>
                        <EmptyDescription>
                            {results.pagination.totalItems > 0
                                ? "Go back to the first page to see the titles in this list."
                                : "No titles match these filters."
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
                    {isGrid ?
                        <MediaGrid
                            isCurrent={false}
                            isConnected={false}
                            mediaType={mediaType}
                            mediaItems={results.items}
                        />
                        :
                        <MediaTable
                            filters={filters}
                            isCurrent={false}
                            isConnected={false}
                            results={results}
                            mediaType={mediaType}
                            onChangePage={patch => void handleFilterChange(patch)}
                        />
                    }
                </div>
            }

            {isGrid &&
                <div className="mt-8">
                    <Pagination
                        currentPage={results.pagination.page}
                        totalPages={results.pagination.totalPages}
                        onChangePage={page => void handleFilterChange({ page })}
                    />
                </div>
            }
        </div>
    );
}


function SharedDynamicView({ token, search, data }: { token: string; search: SharedListSearch; data: Extract<SharedListData, { kind: "dynamic" }> }) {
    const navigate = Route.useNavigate();
    const { view, results, owner, activeMediaTypes } = data;
    const { page = 1, display, sorting, ...browseInputFilters } = search;
    const searchInput = useSearchNavigate(search, { resetScroll: false });

    const mediaTypes = results.mediaTypes;
    const filterMediaTypes = browseInputFilters.mediaType
        ? results.mediaTypes.filter(type => type === browseInputFilters.mediaType)
        : results.mediaTypes;
    const canFilter = filterMediaTypes.length > 0;

    const browse = useBrowseFilters({ allowHideCommon: false, filters: browseInputFilters, scopeTypes: filterMediaTypes });
    const filterOptionsQuery = useQuery({ ...sharedListFiltersOptions(token), enabled: browse.open && canFilter });

    const isGrid = display ? display === "grid" : view.spec.display === "grid";
    const declaredMediaTypes = view.spec.mediaTypes === "all" ? ALL_MEDIA_TYPES : view.spec.mediaTypes;

    const sortScope = mediaTypes.length ? mediaTypes : declaredMediaTypes;
    const sortMediaTypes = browseInputFilters.mediaType && declaredMediaTypes.includes(browseInputFilters.mediaType)
        ? [browseInputFilters.mediaType]
        : sortScope;

    const availableStatuses = getAvailableMediaStatuses(sortMediaTypes);

    const sortingOptions = [
        { value: "default", label: "Saved order" },
        ...getMediaSortOptions(sortMediaTypes, true),
    ];

    const sortLabel = results.sorting !== "default"
        ? sortingOptions.find(option => option.value === results.sorting)?.label
        : undefined;

    const handleFiltersChange = (next: Partial<SharedListSearch>) => {
        const shouldResetSort = "mediaType" in next && sorting && sorting !== "default"
            && !getMediaSortOptions(next.mediaType && mediaTypes.includes(next.mediaType) ? [next.mediaType] : sortScope, true)
                .some(option => option.value === sorting);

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

    const handlePageChange = (nextPage: number) => {
        void navigate({ search: prev => ({ ...prev, page: nextPage }) });
    };

    const filterControl = canFilter ? (
        <MediaBrowseFilterMenu
            personal={true}
            open={browse.open}
            allowHideCommon={false}
            onApply={handleFiltersChange}
            onOpenChange={browse.setOpen}
            filters={browse.scopedFilters}
            error={filterOptionsQuery.error}
            activeCount={browse.activeCount}
            isPending={filterOptionsQuery.isPending}
            searchSource={{ type: "shared", token }}
            onRetry={() => void filterOptionsQuery.refetch()}
            options={{ mediaFilters: {}, ...filterOptionsQuery.data, mediaTypes: filterMediaTypes }}
        />
    ) : undefined;

    return (
        <div className="flex min-w-0 flex-col gap-6 pt-8 pb-12">
            <PageHeader
                asideIcon={Layers3}
                eyebrowIcon={Link2}
                title={view.spec.title}
                asideLabel="Dynamic list"
                asideValue={<>{formatNumber(results.total)} media</>}
                eyebrow={`Shared dynamic list · by ${owner.username}`}
                description={`Read-only shared view of ${owner.username}'s dynamic list. Updates automatically as their tracking changes.`}
            />

            <section className="flex min-w-0 flex-col gap-4 -mt-2" aria-label="Browse this shared dynamic list">
                <MediaBrowseToolbar
                    isGrid={isGrid}
                    filterControl={filterControl}
                    search={searchInput.localSearch}
                    searchLabel="Search this shared dynamic list"
                    onSearchChange={searchInput.handleInputChange}
                    searchPlaceholder="Search within this list..."
                    onGridClick={() => void navigate({ replace: true, search: prev => ({ ...prev, display: isGrid ? "table" : "grid" }) })}
                    selects={[
                        ...(mediaTypes.length > 1 || browseInputFilters.mediaType !== undefined ? [
                            createToolbarMediaTypeSelect(mediaTypes, browseInputFilters.mediaType, nextMediaType => {
                                void handleFiltersChange({
                                    mediaType: nextMediaType,
                                    ...pruneFiltersForMediaTypes(browseInputFilters, nextMediaType ? [nextMediaType] : undefined),
                                });
                            }),
                        ] : []),
                        createToolbarStatusSelect(availableStatuses, browseInputFilters.status, status => void handleFiltersChange({ status })),
                        {
                            key: "sorting",
                            label: "Sort media",
                            items: sortingOptions,
                            value: results.sorting,
                            onChange: value => handleFiltersChange({ sorting: value }),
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
                <DynamicListResults
                    isOwner={false}
                    items={results.items}
                    display={isGrid ? "grid" : "table"}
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
                                : "No titles currently match these rules."
                            }
                        </EmptyDescription>
                    </EmptyHeader>
                    {results.total > 0 &&
                        <EmptyContent>
                            <Button variant="outline" onClick={() => handlePageChange(1)}>
                                Go to first page
                            </Button>
                        </EmptyContent>
                    }
                </Empty>
            }

            <Pagination
                currentPage={results.page}
                totalPages={results.pages}
                onChangePage={handlePageChange}
            />
        </div>
    );
}


function SharedCollectionView({ token, search, data }: { token: string; search: SharedListSearch; data: Extract<SharedListData, { kind: "collection" }> }) {
    const navigate = Route.useNavigate();

    const { collection, owner, results } = data;
    const { display, sorting, ...browseInputFilters } = search;
    const searchInput = useSearchNavigate(search, { resetScroll: false });

    const isGrid = display !== "table";
    const availableMediaTypes = collection.mediaTypes;
    const CollectionTypeIcon = collection.ordered ? ListOrdered : List;

    const selectedMediaTypes = browseInputFilters.mediaType
        ? availableMediaTypes.filter(type => type === browseInputFilters.mediaType)
        : availableMediaTypes;

    const browse = useBrowseFilters({
        personal: false,
        includeStatus: false,
        allowHideCommon: false,
        filters: browseInputFilters,
        scopeTypes: selectedMediaTypes,
    });

    const filterOptionsQuery = useQuery({
        ...sharedListFiltersOptions(token),
        enabled: browse.open && selectedMediaTypes.length > 0,
    });

    const sortingOptions = getMediaSortOptions(selectedMediaTypes, false);
    const effectiveSorting = sortingOptions.find(option => option.value === sorting)?.value ?? ("default" as const);

    const handleFilterChange = (patch: Partial<SharedListSearch>) => {
        return searchInput.updateFilters({ ...patch, page: 1 });
    };

    const handleRemoveFilter = (key: MediaBrowseFilterKey, scope?: MediaBrowseFilterScope) => {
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
        });
    };

    const filterControl = selectedMediaTypes.length > 0 ? (
        <MediaBrowseFilterMenu
            open={browse.open}
            personal={false}
            showActivityFilter={false}
            onApply={handleFilterChange}
            onOpenChange={browse.setOpen}
            filters={browse.scopedFilters}
            error={filterOptionsQuery.error}
            activeCount={browse.activeCount}
            isPending={filterOptionsQuery.isPending}
            searchSource={{ type: "shared", token }}
            onRetry={() => void filterOptionsQuery.refetch()}
            options={{ mediaFilters: {}, ...filterOptionsQuery.data, mediaTypes: selectedMediaTypes }}
        />
    ) : undefined;

    return (
        <div className="mb-8 flex min-w-0 flex-col pt-8">
            <PageHeader
                asideIcon={Layers3}
                eyebrowIcon={Link2}
                title={collection.title}
                asideLabel="In this collection"
                eyebrow={`Shared collection · by ${owner.username}`}
                asideValue={<>{formatNumber(collection.itemsCount)} media</>}
                description={`Read-only shared view of ${owner.username}'s collection.`}
            />

            <div className="flex flex-col gap-4 pb-5 pt-4">
                <MediaBrowseToolbar
                    isGrid={isGrid}
                    filterControl={filterControl}
                    search={searchInput.localSearch}
                    searchLabel="Search this shared collection"
                    searchPlaceholder="Search this collection..."
                    onSearchChange={searchInput.handleInputChange}
                    onGridClick={() => void navigate({ replace: true, search: prev => ({ ...prev, display: isGrid ? "table" : "grid" }) })}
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
                        {
                            key: "sorting",
                            value: effectiveSorting,
                            label: "Sort collection titles",
                            onChange: sorting => handleFilterChange({ sorting }),
                            items: [{ value: "default", label: "Collection order" }, ...sortingOptions],
                        },
                    ]}
                />

                <div className="flex flex-wrap items-center gap-2">
                    <MediaTypeBadges
                        mediaTypes={collection.mediaTypes}
                    />
                    <Badge variant="outline">
                        {collection.ordered
                            ? <><ListOrdered className="size-3"/> Ranked</>
                            : <><List className="size-3"/> Unranked</>
                        }
                    </Badge>
                </div>

                {collection.description &&
                    <p className="w-full whitespace-pre-line rounded-r-lg border-l-2 border-brand/30 bg-muted/30 px-4 py-3
                    text-sm leading-relaxed text-muted-foreground">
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
                        <EmptyMedia variant="icon"><CollectionTypeIcon/></EmptyMedia>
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
                            <Button variant="outline" onClick={() => void navigate({ search: prev => ({ ...prev, page: 1 }) })}>
                                Go to first page
                            </Button>
                        </EmptyContent>
                    }
                </Empty>
                :
                <CollectionResults
                    isConnected={false}
                    onEdited={async () => {
                    }}
                    display={isGrid ? "grid" : "table"}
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
                onChangePage={page => void navigate({ search: prev => ({ ...prev, page }) })}
            />
        </div>
    );
}
