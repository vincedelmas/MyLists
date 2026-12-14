import {useState} from "react";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {formatNumber} from "@/lib/utils/formatting/number";
import {parseRouteParams} from "@/lib/schemas/common.schema";
import {createFileRoute, Link} from "@tanstack/react-router";
import {Layers3, Link2, PencilLine, Pin} from "lucide-react";
import {getMediaSortOptions} from "@/lib/utils/media/sorting";
import {useQuery, useSuspenseQuery} from "@tanstack/react-query";
import {PageHeader} from "@/lib/client/components/general/PageHeader";
import {Pagination} from "@/lib/client/components/general/Pagination";
import {useSearchNavigate} from "@/lib/client/hooks/use-search-navigate";
import {Button, buttonVariants} from "@/lib/client/components/ui/button";
import {ListsBackLink} from "@/lib/client/components/lists/ListsBackLink";
import {QuickActions} from "@/lib/client/components/general/QuickActions";
import type {MediaBrowseFilters} from "@/lib/schemas/media-browse.schema";
import {ALL_MEDIA_TYPES} from "@/lib/media-definitions/definition.registry";
import {BrowseAppliedFilters} from "@/lib/client/components/media/browse/AppliedFilters";
import {DynamicListBadges} from "@/lib/client/components/dynamic-lists/DynamicListBadges";
import {MediaBrowseToolbar} from "@/lib/client/components/media/browse/MediaBrowseToolbar";
import {DynamicListResults} from "@/lib/client/components/dynamic-lists/DynamicListResults";
import {DynamicListActions} from "@/lib/client/components/dynamic-lists/DynamicListActions";
import {ShareListDialog, useIsTargetShared} from "@/lib/client/components/lists/ShareListDialog";
import {MediaBrowseFilterMenu, useBrowseFilters} from "@/lib/client/components/media/browse/MediaBrowseFilterMenu";
import {Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle} from "@/lib/client/components/ui/empty";
import {dynamicListFilterOptionsQuery, dynamicListOptions} from "@/lib/client/react-query/query-options/dynamic-lists.options";
import {dynamicListIdParamSchema, dynamicListSearchSchema, type DynamicListRuntimeFilters} from "@/lib/schemas/dynamic-lists.schema";
import {createToolbarMediaTypeSelect, createToolbarStatusSelect, getAvailableMediaStatuses} from "@/lib/client/components/media/browse/media-browse.config";
import {
    EMPTY_ADVANCED_FILTERS,
    pruneFiltersForMediaTypes,
    type MediaBrowseFilterKey,
    type MediaBrowseFilterScope,
} from "@/lib/client/components/media/browse/media-filter.utils";


export const Route = createFileRoute("/_main/_viewer/lists/dynamic/$listId")({
    params: parseRouteParams(dynamicListIdParamSchema),
    validateSearch: dynamicListSearchSchema,
    loaderDeps: ({ search: { page, view: _display, ...filters } }) => ({ page, filters }),
    loader: ({ params: { listId }, deps: { page, filters }, context: { queryClient } }) => {
        return queryClient.query({ ...dynamicListOptions(listId, page, filters), staleTime: "static" });
    },
    component: DynamicListPage,
    head: ({ loaderData }) => ({
        meta: loaderData ? [{ title: `${loaderData.view.spec.title} - MyLists` }] : [],
    }),
});


function DynamicListPage() {
    const search = Route.useSearch();
    const { currentUser } = useAuth();
    const navigate = Route.useNavigate();
    const { listId } = Route.useParams();
    const [shareOpen, setShareOpen] = useState(false);

    const { page, view: displayOverride, ...filters } = search;
    const { localSearch, handleInputChange, updateFilters } = useSearchNavigate(search, { resetScroll: false });
    const { view, results, isOwner, owner, activeMediaTypes } = useSuspenseQuery(dynamicListOptions(listId, page, filters)).data;

    const isShared = useIsTargetShared({ targetKind: "dynamic", dynamicListId: view.id }, isOwner);

    const mediaTypes = results.mediaTypes;
    const filterMediaTypes = filters.mediaType
        ? results.mediaTypes.filter(type => type === filters.mediaType)
        : results.mediaTypes;

    const canFilter = filterMediaTypes.length > 0;
    const allowHideCommon = !isOwner && !!currentUser;

    const browse = useBrowseFilters({ filters, allowHideCommon, scopeTypes: filterMediaTypes });
    const filterOptionsQuery = useQuery({ ...dynamicListFilterOptionsQuery(listId), enabled: browse.open && canFilter });

    const isGrid = displayOverride ? displayOverride === "grid" : view.spec.display === "grid";
    const declaredMediaTypes = view.spec.mediaTypes === "all" ? ALL_MEDIA_TYPES : view.spec.mediaTypes;

    const sortScope = mediaTypes.length ? mediaTypes : declaredMediaTypes;
    const sortMediaTypes = filters.mediaType && declaredMediaTypes.includes(filters.mediaType) ? [filters.mediaType] : sortScope;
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
        return updateFilters({ ...patch, page: 1 });
    };

    const handleFiltersReset = () => {
        void updateFilters({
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

    const handleDisplayToggle = () => {
        void navigate({ search: prev => ({ ...prev, view: isGrid ? "table" : "grid" }), replace: true });
    };

    const handlePageChange = (page: number) => {
        void navigate({ search: prev => ({ ...prev, page }) });
    };

    const filterControl = canFilter ? (
        <MediaBrowseFilterMenu
            personal={true}
            open={browse.open}
            onOpenChange={browse.setOpen}
            onApply={handleFiltersChange}
            filters={browse.scopedFilters}
            error={filterOptionsQuery.error}
            activeCount={browse.activeCount}
            allowHideCommon={allowHideCommon}
            isPending={filterOptionsQuery.isPending}
            searchSource={{ type: "dynamicList", listId }}
            onRetry={() => void filterOptionsQuery.refetch()}
            options={{ mediaFilters: {}, ...filterOptionsQuery.data, mediaTypes: filterMediaTypes }}
        />
    ) : undefined;

    return (
        <div className="flex min-w-0 flex-col gap-6 pt-8 pb-12">
            <PageHeader
                asideIcon={Layers3}
                asideLabel="Dynamic list"
                eyebrow={<ListsBackLink username={owner.username}/>}
                asideValue={<>{formatNumber(results.total)} media</>}
                description="Media you track that match these rules. Results update as your tracking changes."
                title={
                    <span className="flex items-center gap-2 wrap-anywhere">
                        {view.profilePosition !== null &&
                            <Pin className="size-5 shrink-0 fill-brand/20 text-brand" aria-hidden="true"/>
                        }
                        {isOwner && isShared &&
                            <Link2 aria-label="Shared via link" className="size-5 shrink-0 text-brand"/>
                        }
                        {view.spec.title}
                    </span>
                }
            />

            <section className="flex min-w-0 flex-col gap-4 -mt-2" aria-label="Browse this dynamic list">
                <MediaBrowseToolbar
                    isGrid={isGrid}
                    search={localSearch}
                    filterControl={filterControl}
                    onGridClick={handleDisplayToggle}
                    onSearchChange={handleInputChange}
                    searchLabel="Search this dynamic list"
                    searchPlaceholder="Search within this list..."
                    trailing={
                        <QuickActions username={owner.username} mediaType={filters.mediaType}>
                            {isOwner &&
                                <DynamicListActions
                                    view={view}
                                    isShared={isShared}
                                    onShare={() => setShareOpen(true)}
                                    search={{ page, view: displayOverride, ...filters }}
                                    onDeleted={() => void navigate({ to: "/lists/$username", params: { username: owner.username } })}
                                />
                            }
                        </QuickActions>
                    }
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
                            onChange: value => handleFiltersChange({ sorting: value as MediaBrowseFilters["sorting"] }),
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
                    isOwner={isOwner}
                    items={results.items}
                    display={isGrid ? "grid" : "table"}
                />
                :
                <Empty className="border py-16">
                    <EmptyHeader>
                        <EmptyMedia variant="icon"><Layers3/></EmptyMedia>
                        <EmptyTitle>
                            {results.total > 0 ? "There are no titles on this page" : "Nothing matches just yet"}
                        </EmptyTitle>
                        <EmptyDescription>
                            {results.total > 0
                                ? "Go back to the first page to see the current matches."
                                : "Titles appear automatically when they match this list's rules."
                            }
                        </EmptyDescription>
                    </EmptyHeader>

                    {(results.total > 0 || isOwner) &&
                        <EmptyContent>
                            {results.total > 0 ?
                                <Button variant="outline" onClick={() => handlePageChange(1)}>
                                    Go to first page
                                </Button>
                                :
                                <Link
                                    params={{ listId }}
                                    to="/lists/dynamic/$listId/edit"
                                    className={buttonVariants({ variant: "outline" })}
                                    search={{ page, view: displayOverride, ...filters }}
                                >
                                    <PencilLine data-icon="inline-start"/>
                                    Adjust rules
                                </Link>
                            }
                        </EmptyContent>
                    }
                </Empty>
            }
            <Pagination
                currentPage={results.page}
                totalPages={results.pages}
                onChangePage={handlePageChange}
            />

            {isOwner &&
                <ShareListDialog
                    open={shareOpen}
                    title={view.spec.title}
                    onOpenChange={setShareOpen}
                    canonicalPath={`/lists/dynamic/${view.id}`}
                    target={{ targetKind: "dynamic", dynamicListId: view.id }}
                />
            }
        </div>
    );
}
