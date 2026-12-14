import {Link2, Tag} from "lucide-react";
import {useEffect, useState} from "react";
import {getThemeColor} from "@/lib/client/theme";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {capitalize} from "@/lib/utils/formatting/text";
import {createFileRoute} from "@tanstack/react-router";
import {getMediaSortLabel} from "@/lib/utils/media/sorting";
import {calculateMediaLevel} from "@/lib/utils/media/level";
import {Header} from "@/lib/client/components/media/base/Header";
import {useQuery, useSuspenseQuery} from "@tanstack/react-query";
import {PageHeader} from "@/lib/client/components/general/PageHeader";
import {Pagination} from "@/lib/client/components/general/Pagination";
import {MediaGrid} from "@/lib/client/components/media/base/MediaGrid";
import MediaTable from "@/lib/client/components/media/base/MediaTable";
import {TagsDialog} from "@/lib/client/components/media/base/TagsDialog";
import {useSearchNavigate} from "@/lib/client/hooks/use-search-navigate";
import {QuickActions} from "@/lib/client/components/general/QuickActions";
import {ListsBackLink} from "@/lib/client/components/lists/ListsBackLink";
import {getMediaDefinition} from "@/lib/media-definitions/definition.registry";
import {BrowseAppliedFilters} from "@/lib/client/components/media/browse/AppliedFilters";
import {DropdownMenuGroup, DropdownMenuItem} from "@/lib/client/components/ui/dropdown-menu";
import {EMPTY_ADVANCED_FILTERS} from "@/lib/client/components/media/browse/media-filter.utils";
import {MediaListArgs, mediaListSearchSchema, mediaTypeUsernameSchema, parseRouteParams} from "@/lib/schemas";
import {ShareListDialog, ShareMenuItem, useIsTargetShared} from "@/lib/client/components/lists/ShareListDialog";
import {listFiltersOptions, mediaListOptions, userListHeaderOption} from "@/lib/client/react-query/query-options";
import {MediaBrowseFilterMenu, useBrowseFilters} from "@/lib/client/components/media/browse/MediaBrowseFilterMenu";


export const Route = createFileRoute("/_main/_viewer/lists/tracking/$mediaType/$username")({
    params: parseRouteParams(mediaTypeUsernameSchema),
    validateSearch: mediaListSearchSchema,
    loaderDeps: ({ search: { view: _view, ...search } }) => ({ search }),
    context: ({ params: { mediaType, username }, deps: { search } }) => ({
        mediaListQueryOptions: mediaListOptions(mediaType, username, search),
        userListHeaderQueryOptions: userListHeaderOption(mediaType, username),
    }),
    loader: async ({ context }) => {
        const [, mediaList] = await Promise.all([
            context.queryClient.query({ ...context.userListHeaderQueryOptions, staleTime: "static" }),
            context.queryClient.query({ ...context.mediaListQueryOptions, staleTime: "static" }),
        ]);

        return mediaList;
    },
    component: TrackingListPage,
    head: ({ params: { username, mediaType } }) => ({
        meta: [{ title: `${username} ${capitalize(mediaType)} - MyLists` }],
    }),
});


function TrackingListPage() {
    const filters = Route.useSearch();
    const { currentUser } = useAuth();
    const navigate = Route.useNavigate();
    const { username, mediaType } = Route.useParams();

    const [shareOpen, setShareOpen] = useState(false);
    const [manageTagsOpen, setManageTagsOpen] = useState(false);
    const { mediaListQueryOptions, userListHeaderQueryOptions } = Route.useRouteContext();

    const { timeSpent } = useSuspenseQuery(userListHeaderQueryOptions).data;
    const { userData, ...apiData } = useSuspenseQuery(mediaListQueryOptions).data;
    const searchInput = useSearchNavigate(filters, { resetScroll: false });

    const isCurrent = currentUser?.id === userData.id;
    const isShared = useIsTargetShared({ targetKind: "tracking", mediaType }, isCurrent);

    const allowHideCommon = !isCurrent && !!currentUser;
    const definition = getMediaDefinition(mediaType);
    const { sorting: _labelSorting, ...browseInputFilters } = filters;

    const browse = useBrowseFilters({ allowHideCommon, scopeTypes: [mediaType], filters: browseInputFilters });
    const filterOptionsQuery = useQuery({ ...listFiltersOptions(mediaType, username), enabled: browse.open });

    const lastPage = Math.max(1, apiData.results.pagination.totalPages);
    const isGrid = filters.view ? filters.view === "grid" : (currentUser?.gridListView ?? true);

    useEffect(() => {
        if ((filters.page ?? 1) > lastPage) {
            void navigate({ search: prev => ({ ...prev, page: lastPage }), replace: true, resetScroll: false });
        }
    }, [filters.page, lastPage, navigate]);

    const handleGridToggle = () => {
        void navigate({ search: prev => ({ ...prev, view: isGrid ? "list" : "grid" }), replace: true });
    };

    const handleFilterChange = (patch: Partial<MediaListArgs>) => {
        const page = patch.page ?? 1;
        return searchInput.updateFilters({ ...patch, page });
    };

    const handleResetFilters = () => {
        void handleFilterChange({ ...EMPTY_ADVANCED_FILTERS, search: undefined, sorting: undefined });
    };

    const hasCustomSort = apiData.results.pagination.sorting !== getMediaSortLabel(definition, definition.sorting.default);

    const filterControl = (
        <MediaBrowseFilterMenu
            personal={true}
            open={browse.open}
            filters={browse.scopedFilters}
            error={filterOptionsQuery.error}
            activeCount={browse.activeCount}
            onOpenChange={browse.setOpen}
            allowHideCommon={allowHideCommon}
            isPending={filterOptionsQuery.isPending}
            onApply={patch => handleFilterChange(patch)}
            searchSource={{ type: "tracking", username }}
            onRetry={() => void filterOptionsQuery.refetch()}
            options={{ mediaFilters: {}, ...filterOptionsQuery.data, mediaTypes: [mediaType] }}
        />
    );

    return (
        <div className="mb-8 flex min-w-0 flex-col gap-4 pt-8">
            <PageHeader
                eyebrow={<ListsBackLink username={username}/>}
                asideLabel={`${capitalize(mediaType)} level`}
                title={
                    <span className="flex items-center gap-2">
                        {isCurrent && isShared && <Link2 aria-label="Shared via link" className="size-5 shrink-0 text-brand"/>}
                        {isCurrent ? `Your ${capitalize(mediaType)}` : `${username}'s ${capitalize(mediaType)}`}
                    </span>
                }
                asideValue={
                    <span className="font-bold" style={{ color: getThemeColor(mediaType) }}>
                        {Math.floor(calculateMediaLevel(timeSpent))}
                    </span>
                }
                description={isCurrent
                    ? "Everything you track here, with your ratings and progress."
                    : `Everything ${username} tracks here, with their ratings and progress.`
                }
            />

            <Header
                isGrid={isGrid}
                status={filters.status}
                filterControl={filterControl}
                onGridClick={handleGridToggle}
                search={searchInput.localSearch}
                allStatuses={definition.statuses}
                pagination={apiData.results.pagination}
                onSearchChange={searchInput.handleInputChange}
                onSortChange={({ sorting }) => void handleFilterChange({ sorting })}
                onStatusChange={({ status }) => void handleFilterChange({ status })}
                trailing={
                    <QuickActions username={username} mediaType={mediaType}>
                        {isCurrent &&
                            <DropdownMenuGroup>
                                <ShareMenuItem
                                    isShared={isShared}
                                    onSelect={() => setShareOpen(true)}
                                />
                                <DropdownMenuItem onClick={() => setManageTagsOpen(true)}>
                                    <Tag/>
                                    Manage tags
                                </DropdownMenuItem>
                            </DropdownMenuGroup>
                        }
                    </QuickActions>
                }
            />

            <BrowseAppliedFilters
                singleMediaType={mediaType}
                onReset={handleResetFilters}
                hasCustomSort={hasCustomSort}
                filters={browse.scopedFilters}
                itemLabel={capitalize(mediaType)}
                total={apiData.results.pagination.totalItems}
                totalPages={apiData.results.pagination.totalPages}
                onRemove={(key, scope) => void handleFilterChange(browse.removeFilter(key, scope))}
            />

            <div className="animate-in fade-in duration-500">
                {isGrid ?
                    <MediaGrid
                        isCurrent={isCurrent}
                        mediaType={mediaType}
                        mediaItems={apiData.results.items}
                    />
                    :
                    <MediaTable
                        filters={filters}
                        mediaType={mediaType}
                        isCurrent={isCurrent}
                        results={apiData.results}
                        onChangePage={patch => void handleFilterChange(patch)}
                    />
                }
            </div>

            {isGrid &&
                <div className="mt-8">
                    <Pagination
                        currentPage={apiData.results.pagination.page}
                        totalPages={apiData.results.pagination.totalPages}
                        onChangePage={(page) => void handleFilterChange({ page })}
                    />
                </div>
            }

            {isCurrent &&
                <>
                    <ShareListDialog
                        open={shareOpen}
                        onOpenChange={setShareOpen}
                        title={`${capitalize(mediaType)} list`}
                        target={{ targetKind: "tracking", mediaType }}
                        canonicalPath={`/lists/tracking/${mediaType}/${username}`}
                    />
                    <TagsDialog
                        mediaType={mediaType}
                        open={manageTagsOpen}
                        onOpenChange={setManageTagsOpen}
                    />
                </>
            }
        </div>
    );
}
