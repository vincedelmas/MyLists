import {useEffect, useRef, useState} from "react";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {Badge} from "@/lib/client/components/ui/badge";
import {formatNumber} from "@/lib/utils/formatting/number";
import {createFileRoute, Link} from "@tanstack/react-router";
import {getMediaSortOptions} from "@/lib/utils/media/sorting";
import {PageHeader} from "@/lib/client/components/general/PageHeader";
import {EmptyState} from "@/lib/client/components/general/EmptyState";
import {Pagination} from "@/lib/client/components/general/Pagination";
import {PrivacyIcon} from "@/lib/client/components/general/MainIcons";
import {getActiveMediaTypes} from "@/lib/utils/media/list-activation";
import {useSearchNavigate} from "@/lib/client/hooks/use-search-navigate";
import {ListsBackLink} from "@/lib/client/components/lists/ListsBackLink";
import {QuickActions} from "@/lib/client/components/general/QuickActions";
import {LoadingButton} from "@/lib/client/components/general/LoadingButton";
import {postRecordCollectionView} from "@/lib/server/functions/collections";
import {MediaTypeBadges} from "@/lib/client/components/lists/MediaTypeBadges";
import {CollectionStats} from "@/lib/client/components/collections/CollectionStats";
import {CollectionActions} from "@/lib/client/components/collections/CollectionActions";
import {CollectionResults} from "@/lib/client/components/collections/CollectionResults";
import {BrowseAppliedFilters} from "@/lib/client/components/media/browse/AppliedFilters";
import {MediaBrowseToolbar} from "@/lib/client/components/media/browse/MediaBrowseToolbar";
import {ArrowLeft, Copy, Heart, Layers3, Link2, List, ListOrdered, Pin} from "lucide-react";
import {useMutation, useQuery, useQueryClient, useSuspenseQuery} from "@tanstack/react-query";
import {ShareListDialog, useIsTargetShared} from "@/lib/client/components/lists/ShareListDialog";
import {collectionBrowseSearchSchema, collectionIdSchema, parseRouteParams} from "@/lib/schemas";
import {MediaBrowseFilterMenu, useBrowseFilters} from "@/lib/client/components/media/browse/MediaBrowseFilterMenu";
import {useCopyCollectionMutation, useToggleCollectionLikeMutation} from "@/lib/client/react-query/query-mutations/collections.mutations";
import {
    collectionDetailsReadOptions,
    collectionDetailsReadQueryKey,
    collectionFilterOptionsQuery,
    collectionFilterOptionsQueryKey,
} from "@/lib/client/react-query/query-options";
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
    stripPersonalScopedFilters,
    type MediaBrowseFilterKey,
    type MediaBrowseFilterScope,
} from "@/lib/client/components/media/browse/media-filter.utils";


export const Route = createFileRoute("/_main/_viewer/lists/collections/$collectionId")({
    validateSearch: collectionBrowseSearchSchema,
    loaderDeps: ({ search: { display: _display, fromCommunity: _fromCommunity, ...filters } }) => ({ filters }),
    params: parseRouteParams(collectionIdSchema),
    context: ({ params: { collectionId }, deps: { filters } }) => ({
        collectionDetailsQueryOptions: collectionDetailsReadOptions(collectionId, filters),
    }),
    loader: ({ context }) => {
        return context.queryClient.query({ ...context.collectionDetailsQueryOptions, staleTime: "static" });
    },
    head: ({ loaderData }) => ({
        meta: loaderData ? [{ title: `${loaderData.collection.title} - MyLists` }] : [],
    }),
    component: CollectionViewer,
});


function CollectionViewer() {
    const navigate = Route.useNavigate();
    const queryClient = useQueryClient();
    const { collectionId } = Route.useParams();
    const { isAnonymous, currentUser } = useAuth();

    const { fromCommunity, ...filters } = Route.useSearch();
    const [shareOpen, setShareOpen] = useState(false);
    const countedCollection = useRef<number | null>(null);
    const { mutate: recordView } = useMutation({ mutationFn: postRecordCollectionView, meta: { noErrorToast: true, invalidation: "none" } });

    useEffect(() => {
        if (countedCollection.current === collectionId) return;
        countedCollection.current = collectionId;
        recordView({ data: { collectionId } });
    }, [collectionId, recordView]);

    const copyMutation = useCopyCollectionMutation();
    const searchInput = useSearchNavigate(filters, { resetScroll: false });

    const { collectionDetailsQueryOptions } = Route.useRouteContext();
    const apiData = useSuspenseQuery(collectionDetailsQueryOptions).data;
    const toggleLikeMutation = useToggleCollectionLikeMutation(collectionId);

    const { collection, items, isLiked, capabilities } = apiData;
    const isOwner = currentUser?.id === collection.ownerId;
    const isShared = useIsTargetShared({ targetKind: "collection", collectionId: collection.id }, isOwner);
    const CollectionTypeIcon = collection.ordered ? ListOrdered : List;

    const isGrid = filters.display !== "table";
    const hasActions = capabilities.like || capabilities.copy;

    const availableMediaTypes = collection.mediaTypes;
    const selectedMediaTypes = filters.mediaType
        ? availableMediaTypes.filter(type => type === filters.mediaType)
        : availableMediaTypes;

    const personal = !isAnonymous && filters.library !== "out";
    const showTrackingControls = !isAnonymous && filters.library === "in";
    const browse = useBrowseFilters({
        filters,
        personal,
        allowHideCommon: false,
        scopeTypes: selectedMediaTypes,
        includeStatus: !showTrackingControls,
    });

    const filterOptionsQuery = useQuery({
        ...collectionFilterOptionsQuery(collectionId, filters.library),
        enabled: browse.open && selectedMediaTypes.length > 0,
    });

    const availableStatuses = getAvailableMediaStatuses(selectedMediaTypes);
    const sortingOptions = getMediaSortOptions(selectedMediaTypes, showTrackingControls);
    const effectiveSorting = filters.sorting && sortingOptions.some(option => option.value === filters.sorting)
        ? filters.sorting
        : "default";

    const handleFilterChange = (patch: Partial<typeof filters>) => {
        return searchInput.updateFilters({ ...patch, page: 1 });
    };

    const handleRemoveFilter = (key: MediaBrowseFilterKey, scope?: MediaBrowseFilterScope) => {
        if (key === "library") {
            handleLibraryChange("all");
            return;
        }

        const { hideCommon: _hideCommon, ...patch } = browse.removeFilter(key, scope);
        void handleFilterChange({ ...patch, ...(key === "mediaType" && { sorting: undefined }) });
    };

    const handleLibraryChange = (library: string) => {
        const availableSorting = getMediaSortOptions(selectedMediaTypes, !isAnonymous && library === "in");

        void handleFilterChange({
            ...(library === "out" && {
                ...CLEARED_PERSONAL_COMMON_FILTERS,
                mediaFilters: stripPersonalScopedFilters(filters.mediaFilters),
            }),
            library: library === "all" ? undefined : library as typeof filters.library,
            sorting: filters.sorting === "default" || availableSorting.some(option => option.value === filters.sorting)
                ? filters.sorting
                : undefined,
        });
    };

    const handleResetFilters = () => {
        const { hideCommon: _hideCommon, ...browseReset } = EMPTY_ADVANCED_FILTERS;
        void handleFilterChange({
            ...browseReset,
            search: undefined,
            library: undefined,
            sorting: undefined,
            mediaType: undefined,
        });
    };

    const handleEdited = async () => {
        await Promise.all([
            queryClient.invalidateQueries({ queryKey: collectionDetailsReadQueryKey(collectionId) }),
            queryClient.invalidateQueries({ queryKey: collectionFilterOptionsQueryKey(collectionId) }),
        ]);
    };

    const handleLikeCollection = () => {
        toggleLikeMutation.mutate({ data: { collectionId } });
    };

    const handleCopyCollection = async () => {
        const result = await copyMutation.mutateAsync({ data: { collectionId } });
        await navigate({ to: "/lists/collections/$collectionId/edit", params: { collectionId: result.id } });
    };

    const onChangePage = (nextPage: number) => {
        void navigate({ search: prev => ({ ...prev, page: nextPage }) });
    };

    const filterControl = selectedMediaTypes.length > 0 ? (
        <MediaBrowseFilterMenu
            open={browse.open}
            personal={personal}
            onApply={handleFilterChange}
            onOpenChange={browse.setOpen}
            filters={browse.scopedFilters}
            error={filterOptionsQuery.error}
            activeCount={browse.activeCount}
            isPending={filterOptionsQuery.isPending}
            onRetry={() => void filterOptionsQuery.refetch()}
            searchSource={{ type: "collection", collectionId, library: filters.library }}
            options={{ mediaFilters: {}, ...filterOptionsQuery.data, mediaTypes: selectedMediaTypes }}
        />
    ) : undefined;

    return (
        <div className="mb-8 flex min-w-0 flex-col pt-8">
            <PageHeader
                asideIcon={Layers3}
                asideLabel="In this collection"
                asideValue={<>{formatNumber(collection.itemsCount)} media</>}
                title={
                    <span className="flex items-center gap-2 wrap:anywhere">
                        {collection.profilePosition !== null &&
                            <Pin
                                aria-hidden="true"
                                className="size-5 shrink-0 fill-brand/20 text-brand"
                            />
                        }
                        {isOwner && isShared &&
                            <Link2
                                aria-label="Shared via link"
                                className="size-5 shrink-0 text-brand"
                            />
                        }
                        {collection.title}
                    </span>
                }
                eyebrow={fromCommunity ?
                    <Link
                        search={fromCommunity}
                        to="/collections/discover"
                        className="inline-flex items-center gap-2 rounded-sm text-brand outline-none transition-colors
                        hover:text-brand/80 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2
                        focus-visible:ring-offset-background"
                    >
                        <ArrowLeft className="size-4"/> Community collections
                    </Link>
                    :
                    <ListsBackLink username={collection.ownerName}/>
                }
                description={
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                        Made by
                        <Link
                            to="/profile/$username"
                            params={{ username: collection.ownerName }}
                            className="inline-flex items-center gap-1.5 font-medium text-foreground transition-colors hover:text-brand"
                        >
                            {collection.ownerName}
                        </Link>
                    </span>
                }
            />

            <div className="flex flex-col gap-4 pb-5 pt-4">
                <MediaBrowseToolbar
                    isGrid={isGrid}
                    filterControl={filterControl}
                    search={searchInput.localSearch}
                    searchLabel="Search this collection"
                    searchPlaceholder="Search this collection..."
                    onSearchChange={searchInput.handleInputChange}
                    onGridClick={() => navigate({ replace: true, search: prev => ({ ...prev, display: isGrid ? "table" : "grid" }) })}
                    trailing={
                        <QuickActions mediaType={filters.mediaType} username={collection.ownerName}>
                            {(isOwner || capabilities.edit || capabilities.delete) &&
                                <CollectionActions
                                    isShared={isShared}
                                    collection={collection}
                                    capabilities={capabilities}
                                    fromCommunity={fromCommunity}
                                    onShare={() => setShareOpen(true)}
                                    onDeleted={() => {
                                        if (fromCommunity) {
                                            void navigate({ to: "/collections/discover", search: fromCommunity });
                                        }
                                        else {
                                            void navigate({ to: "/lists/$username", params: { username: collection.ownerName } });
                                        }
                                    }}
                                />
                            }
                        </QuickActions>
                    }
                    selects={[
                        ...(availableMediaTypes.length > 1 || filters.mediaType !== undefined ? [
                            createToolbarMediaTypeSelect(availableMediaTypes, filters.mediaType, nextMediaType => {
                                void handleFilterChange({
                                    sorting: undefined,
                                    mediaType: nextMediaType,
                                    ...pruneFiltersForMediaTypes(filters, nextMediaType ? [nextMediaType] : undefined),
                                });
                            }),
                        ] : []),
                        ...(!isAnonymous ? [{
                            key: "library",
                            label: "Filter by library",
                            onChange: handleLibraryChange,
                            value: filters.library ?? "all",
                            items: MEDIA_BROWSE_LIBRARY_OPTIONS,
                        }] : []),
                        ...(showTrackingControls ? [
                            createToolbarStatusSelect(availableStatuses, filters.status, status => void handleFilterChange({ status })),
                        ] : []),
                        {
                            key: "sorting",
                            label: "Sort collection titles",
                            value: effectiveSorting,
                            items: [{ value: "default", label: "Collection order" }, ...sortingOptions],
                            onChange: (sorting: string) => handleFilterChange({
                                sorting: sorting as typeof filters.sorting,
                            }),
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
                        <Badge variant="outline">
                            <PrivacyIcon className="size-4" type={collection.privacy}/>
                            {collection.privacy}
                        </Badge>
                        <span className="h-4 border-l max-sm:hidden" aria-hidden="true"/>
                        <CollectionStats collection={collection}/>
                    </div>

                    {hasActions &&
                        <div className="flex h-6 items-center gap-3 border-l pl-4">
                            {capabilities.like &&
                                <LoadingButton
                                    size="bare"
                                    variant="ghost"
                                    onClick={handleLikeCollection}
                                    isLoading={toggleLikeMutation.isPending}
                                    className="gap-1.5 text-xs text-muted-foreground"
                                    icon={<Heart className={`size-3.5 ${isLiked ? "fill-favorite text-favorite" : "text-brand"}`}/>}
                                >
                                    {isLiked ? "Liked" : "Like"}
                                </LoadingButton>
                            }
                            {capabilities.copy &&
                                <LoadingButton
                                    size="bare"
                                    variant="ghost"
                                    onClick={handleCopyCollection}
                                    isLoading={copyMutation.isPending}
                                    icon={<Copy data-icon="inline-start"/>}
                                    className="gap-1.5 text-xs text-muted-foreground"
                                >
                                    Copy
                                </LoadingButton>
                            }
                        </div>
                    }
                </div>

                {collection.description &&
                    <p className="w-full whitespace-pre-line rounded-r-lg border-l-2 border-brand/30 bg-muted/30 px-4 py-3 text-sm leading-relaxed text-muted-foreground">
                        {collection.description}
                    </p>
                }

                <BrowseAppliedFilters
                    total={apiData.total}
                    totalPages={apiData.pages}
                    onReset={handleResetFilters}
                    onRemove={handleRemoveFilter}
                    filters={{ ...browse.scopedFilters, sorting: effectiveSorting }}
                    singleMediaType={selectedMediaTypes.length === 1 ? selectedMediaTypes[0] : undefined}
                />
            </div>

            {items.length === 0 ?
                <EmptyState
                    icon={CollectionTypeIcon}
                    className="rounded-xl border py-20 shadow-xs"
                    message={collection.itemsCount === 0
                        ? "This collection does not have any media yet."
                        : "No titles match these filters."
                    }
                />
                :
                <CollectionResults
                    onEdited={handleEdited}
                    isConnected={!isAnonymous}
                    display={isGrid ? "grid" : "table"}
                    activeMediaTypes={getActiveMediaTypes(currentUser?.settings)}
                    items={items.map(item => ({
                        ...item,
                        imageCover: item.mediaCover,
                        rank: collection.ordered ? item.orderIndex : undefined,
                    }))}
                />
            }

            <Pagination
                currentPage={apiData.page}
                totalPages={apiData.pages}
                onChangePage={onChangePage}
            />

            {isOwner &&
                <ShareListDialog
                    open={shareOpen}
                    title={collection.title}
                    onOpenChange={setShareOpen}
                    collectionPrivacy={collection.privacy}
                    canonicalPath={`/lists/collections/${collection.id}`}
                    target={{ targetKind: "collection", collectionId: collection.id }}
                />
            }
        </div>
    );
}
