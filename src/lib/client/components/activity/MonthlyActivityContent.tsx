import {useState} from "react";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {Label} from "@/lib/client/components/ui/label";
import {Switch} from "@/lib/client/components/ui/switch";
import {Button} from "@/lib/client/components/ui/button";
import {ActivityKind, MediaType} from "@/lib/utils/enums";
import {CalendarDays, History, LayoutGrid, Plus} from "lucide-react";
import {useQuery, useSuspenseQuery} from "@tanstack/react-query";
import {PageHeader} from "@/lib/client/components/general/PageHeader";
import {EmptyState} from "@/lib/client/components/general/EmptyState";
import {Pagination} from "@/lib/client/components/general/Pagination";
import {getActiveMediaTypes} from "@/lib/utils/media/list-activation";
import type {ActivitySort, MonthlyActivitySearch} from "@/lib/schemas";
import {CalendarNav} from "@/lib/client/components/activity/CalendarNav";
import {useSearchNavigate} from "@/lib/client/hooks/use-search-navigate";
import {formatMonth, formatMonthYear} from "@/lib/utils/formatting/date";
import {QuickActions} from "@/lib/client/components/general/QuickActions";
import {formatMinutes, formatNumber} from "@/lib/utils/formatting/number";
import {MediaListGrid} from "@/lib/client/components/media/base/MediaListGrid";
import {getMediaDefinition} from "@/lib/media-definitions/definition.registry";
import {MEDIA_SORT_DEFINITIONS} from "@/lib/media-definitions/base/media-sorting";
import {BrowseAppliedFilters} from "@/lib/client/components/media/browse/AppliedFilters";
import {MediaCardEditAction} from "@/lib/client/components/media/base/MediaCardEditAction";
import {MonthlyActivityStats} from "@/lib/client/components/activity/MonthlyActivityStats";
import {MonthlyActivityTable} from "@/lib/client/components/activity/MonthlyActivityTable";
import {MediaBrowseToolbar} from "@/lib/client/components/media/browse/MediaBrowseToolbar";
import type {MonthlyActivityEditor, MonthlyActivityOccurrence} from "@/lib/types/activity.types";
import {MonthlyActivityAddDialog} from "@/lib/client/components/activity/MonthlyActivityAddDialog";
import {MonthlyActivityEditDialog} from "@/lib/client/components/activity/MonthlyActivityEditDialog";
import {MonthlyActivityStatusIcons} from "@/lib/client/components/activity/MonthlyActivityStatusIcons";
import {YearlyActivityOccurrencesDialog} from "@/lib/client/components/activity/YearlyActivityOccurrencesDialog";
import {MediaBrowseFilterMenu, useBrowseFilters} from "@/lib/client/components/media/browse/MediaBrowseFilterMenu";
import {ACTIVITY_KIND_OPTIONS, createToolbarMediaTypeSelect} from "@/lib/client/components/media/browse/media-browse.config";
import {monthlyActivityFilterOptionsQuery, monthlyActivityOptions, monthlyActivityStatsOptions} from "@/lib/client/react-query/query-options";
import {
    EMPTY_ADVANCED_FILTERS,
    pickAdvancedBrowseFilters,
    pruneFiltersForMediaTypes,
    type MediaBrowseFilterKey,
    type MediaBrowseFilterScope,
} from "@/lib/client/components/media/browse/media-filter.utils";
import {
    MediaCard,
    MediaCardDetails,
    MediaCardFooter,
    MediaCardLeftCorner,
    MediaCardMeta,
    MediaCardRightCorner,
    MediaCardSignals,
    MediaCardTitle,
    MediaCardType,
} from "@/lib/client/components/media/base/MediaCard";


const activitySortItems: { label: string; value: ActivitySort }[] = [
    { label: "Latest activity", value: "latest" },
    { label: "Oldest activity", value: "oldest" },
    { label: MEDIA_SORT_DEFINITIONS.title_asc.label, value: "title_asc" },
    { label: MEDIA_SORT_DEFINITIONS.title_desc.label, value: "title_desc" },
    { label: "Most time", value: "time_desc" },
    { label: "Least time", value: "time_asc" },
];


interface MonthlyActivityContentProps {
    username: string;
    filters: MonthlyActivitySearch;
    activityQueryOptions: ReturnType<typeof monthlyActivityOptions>;
    activityStatsQueryOptions: ReturnType<typeof monthlyActivityStatsOptions>;
}


export function MonthlyActivityContent(props: MonthlyActivityContentProps) {
    const { username, filters, activityQueryOptions, activityStatsQueryOptions } = props;

    const { currentUser } = useAuth();
    const canEdit = currentUser?.name === username;
    const [addActivity, setAddActivity] = useState(false);
    const [editActivity, setEditActivity] = useState<MonthlyActivityEditor | null>(null);
    const { localSearch, handleInputChange, updateFilters } = useSearchNavigate(filters, { resetScroll: false });
    const [occurrencesActivity, setOccurrencesActivity] = useState<MonthlyActivityEditor | null>(null);

    const apiData = useSuspenseQuery(activityQueryOptions).data;
    const activityStats = useSuspenseQuery(activityStatsQueryOptions).data;

    const { page, view, display, sort, activeTab, hiddenOnly, activityKind, year, month, search = "" } = filters;
    const trimmedSearch = search.trim() || undefined;

    const sheetMediaTypes = activeTab === "all"
        ? apiData.mediaTypes
        : apiData.mediaTypes.filter(type => type === activeTab);
    const canFilter = sheetMediaTypes.length > 0;

    const browse = useBrowseFilters({
        includeStatus: true,
        scopeTypes: activeTab !== "all" ? [activeTab] : undefined,
        filters: {
            page,
            ...pickAdvancedBrowseFilters(filters),
            search: trimmedSearch,
            mediaType: activeTab !== "all" ? activeTab : undefined,
        },
    });

    const filterOptionsQuery = useQuery({
        ...monthlyActivityFilterOptionsQuery(username, { year, month, view, hiddenOnly }),
        enabled: browse.open && canFilter,
    });

    const activeMediaTypes = currentUser
        ? getActiveMediaTypes(currentUser.settings)
        : apiData.mediaTypes;

    const handleFilterChange = (next: Partial<MonthlyActivitySearch>) => {
        return updateFilters({ page: 1, ...next });
    };

    const handleFilterRemove = (key: MediaBrowseFilterKey, scope?: MediaBrowseFilterScope) => {
        if (key === "mediaType") {
            void handleFilterChange({ activeTab: "all" });
            return;
        }
        if (key === "search") {
            void handleFilterChange({ search: undefined });
            return;
        }
        const { mediaType: _mt, library: _lib, hideCommon: _hc, activity: _act, ...patch } = browse.removeFilter(key, scope);
        void handleFilterChange(patch);
    };

    const handleOccurrenceSelect = (occurrence: MonthlyActivityOccurrence) => {
        const [year, month] = occurrence.monthBucket.split("-");
        setOccurrencesActivity(null);
        void handleFilterChange({ year, month, view: "month" });
    };

    const periodLabel = view === "year" ? year : `${formatMonth(month)} ${year}`;
    const hasActiveFilters = browse.activeCount > 0 || activeTab !== "all" || activityKind !== ActivityKind.ALL || !!trimmedSearch;

    const calendarNavigation = (
        <CalendarNav
            view={view}
            activeYear={Number(year)}
            activeMonth={Number(month)}
            onDateChange={(year, month, nextView) => handleFilterChange({ year, month, view: nextView, activeTab: "all" })}
        />
    );

    const filterControl = canFilter ? (
        <MediaBrowseFilterMenu
            personal={true}
            open={browse.open}
            showActivityFilter={false}
            onOpenChange={browse.setOpen}
            filters={browse.scopedFilters}
            error={filterOptionsQuery.error}
            activeCount={browse.activeCount}
            isPending={filterOptionsQuery.isPending}
            onRetry={() => void filterOptionsQuery.refetch()}
            options={{ mediaFilters: {}, ...filterOptionsQuery.data, mediaTypes: sheetMediaTypes }}
            searchSource={{ type: "activity", username, year, month, view, hiddenOnly }}
            onApply={({ hideCommon: _hc, activity: _act, ...next }) => handleFilterChange(next)}
        />
    ) : undefined;

    return (
        <div className="mb-8 flex flex-col pt-8">
            <PageHeader
                eyebrow="Month by month"
                asideIcon={CalendarDays}
                asideValue={periodLabel}
                eyebrowIcon={CalendarDays}
                asideLabel="Current period"
                navigation={calendarNavigation}
                title={`${username}'s activity`}
                description={`See what ${username} watched, read, played, month by month.`}
            />

            <MonthlyActivityStats stats={activityStats}/>

            <section className="pt-6">
                <MediaBrowseToolbar
                    search={localSearch}
                    isGrid={display === "grid"}
                    filterControl={filterControl}
                    onSearchChange={handleInputChange}
                    searchLabel="Search recorded activity"
                    onGridClick={() => updateFilters({ display: display === "grid" ? "table" : "grid" })}
                    trailing={<QuickActions username={username} mediaType={activeTab === "all" ? undefined : activeTab}/>}
                    searchPlaceholder={view === "year"
                        ? `Search ${year} activity by title...`
                        : "Search monthly activity by title..."
                    }
                    selects={[
                        {
                            key: "kind",
                            value: activityKind,
                            items: [...ACTIVITY_KIND_OPTIONS],
                            label: "Filter by activity kind",
                            onChange: (value: string) => handleFilterChange({ activityKind: value as ActivityKind }),
                        },
                        createToolbarMediaTypeSelect(
                            apiData.mediaTypes,
                            activeTab === "all" ? undefined : activeTab,
                            nextMediaType => {
                                void handleFilterChange({
                                    activeTab: nextMediaType ?? "all",
                                    ...pruneFiltersForMediaTypes(filters, nextMediaType ? [nextMediaType] : undefined),
                                });
                            },
                        ),
                        {
                            key: "sort",
                            value: sort,
                            label: "Sort activity",
                            items: activitySortItems,
                            onChange: (value: string) => handleFilterChange({ sort: value as ActivitySort }),
                        },
                    ]}
                    actions={canEdit &&
                        <>
                            <Button onClick={() => setAddActivity(true)}>
                                <Plus data-icon="inline-start"/>
                                Add activity
                            </Button>
                            <div className="flex min-h-9 items-center gap-2">
                                <Switch
                                    id="hidden-only"
                                    checked={hiddenOnly}
                                    onCheckedChange={checked => handleFilterChange({ hiddenOnly: checked, activeTab: "all" })}
                                />
                                <Label htmlFor="hidden-only" className="whitespace-nowrap text-sm">
                                    Hidden only
                                </Label>
                            </div>
                        </>
                    }
                />

                <div className="pt-3">
                    <BrowseAppliedFilters
                        total={apiData.total}
                        totalPages={apiData.pages}
                        hasCustomSort={sort !== "latest"}
                        filters={browse.scopedFilters}
                        onRemove={handleFilterRemove}
                        singleMediaType={sheetMediaTypes.length === 1 ? sheetMediaTypes[0] : undefined}
                        onReset={() => {
                            const { hideCommon: _hc, activity: _act, ...browseReset } = EMPTY_ADVANCED_FILTERS;
                            void handleFilterChange({
                                ...browseReset,
                                sort: "latest",
                                activeTab: "all",
                                search: undefined,
                                hiddenOnly: false,
                                activityKind: ActivityKind.ALL,
                            });
                        }}
                        additionalGroups={[
                            ...(activityKind !== ActivityKind.ALL ? [{
                                key: "activityKind", label: "Activity", items: [{
                                    key: activityKind,
                                    label: ACTIVITY_KIND_OPTIONS.find(filter => filter.value === activityKind)!.label,
                                    removeLabel: "Remove activity kind filter",
                                    onRemove: () => void handleFilterChange({ activityKind: ActivityKind.ALL }),
                                }],
                            }] : []),
                            ...(hiddenOnly ? [{
                                key: "hiddenOnly", label: "Visibility", items: [{
                                    key: "hiddenOnly", label: "Hidden only", removeLabel: "Remove hidden-only filter",
                                    onRemove: () => void handleFilterChange({ hiddenOnly: false }),
                                }],
                            }] : []),
                        ]}
                    />
                </div>

                {apiData.items.length === 0 &&
                    <EmptyState
                        iconSize={44}
                        icon={LayoutGrid}
                        className="mt-5 min-h-64 rounded-xl border shadow-xs"
                        message={apiData.total > 0
                            ? "There are no titles on this page."
                            : hasActiveFilters
                                ? "No activity matches these filters."
                                : hiddenOnly
                                    ? `No hidden ${view === "year" ? "yearly" : "monthly"} activity.`
                                    : `No activity recorded ${view === "year" ? "this year" : "this month"}.`
                        }
                    />
                }

                {apiData.items.length > 0 && display === "table" &&
                    <MonthlyActivityTable
                        view={view}
                        canEdit={canEdit}
                        rows={apiData.items}
                        onEdit={setEditActivity}
                        showMediaType={activeTab === "all"}
                        onOccurrences={setOccurrencesActivity}
                    />
                }

                {apiData.items.length > 0 && display === "grid" &&
                    <MediaListGrid className="pt-5">
                        {apiData.items.map((row) =>
                            <MediaCard key={row.id} mediaType={row.mediaType} item={row}>
                                {row.mediaType !== MediaType.MOVIES && row.mediaType !== MediaType.GAMES &&
                                    <MediaCardLeftCorner>
                                        {formatNumber(row.progressGained)} {getMediaDefinition(row.mediaType).progress.unit.short}
                                    </MediaCardLeftCorner>
                                }

                                <MediaCardType mediaType={row.mediaType}/>

                                {view === "month" && canEdit &&
                                    <MediaCardRightCorner>
                                        <MediaCardEditAction
                                            onClick={() => setEditActivity(row)}
                                            label={`Edit Monthly Activity for ${row.mediaName}`}
                                        />
                                    </MediaCardRightCorner>
                                }

                                {view === "year" && row.occurrences && row.occurrences.length > 1 &&
                                    <MediaCardRightCorner>
                                        <Button
                                            size="bare"
                                            type="button"
                                            variant="ghost"
                                            onClick={() => setOccurrencesActivity(row)}
                                            title={`View yearly activity for ${row.mediaName}`}
                                            aria-label={`View yearly activity for ${row.mediaName}`}
                                        >
                                            <History data-icon="inline-start"/>
                                        </Button>
                                    </MediaCardRightCorner>
                                }

                                <MediaCardFooter>
                                    <MediaCardTitle title={row.mediaName} className="tracking-tight">
                                        {row.mediaName}
                                    </MediaCardTitle>
                                    <MediaCardMeta className="justify-start">
                                        <MediaCardSignals className="ml-0">
                                            <MonthlyActivityStatusIcons row={row}/>
                                            <span aria-hidden="true" className="text-muted-foreground">•</span>
                                        </MediaCardSignals>
                                        <MediaCardDetails>
                                            {formatMinutes(row.timeGained)}

                                            {view === "year" && row.occurrences?.length === 1 &&
                                                <span>{formatMonthYear(row.lastActivityAt, { month: "short" })}</span>
                                            }
                                        </MediaCardDetails>
                                    </MediaCardMeta>
                                </MediaCardFooter>
                            </MediaCard>
                        )}
                    </MediaListGrid>
                }

                <Pagination
                    currentPage={page}
                    totalPages={apiData.pages}
                    onChangePage={(nextPage) => updateFilters({ page: nextPage })}
                />
            </section>

            {editActivity &&
                <MonthlyActivityEditDialog
                    open={true}
                    activity={editActivity}
                    onOpenChange={() => setEditActivity(null)}
                />
            }

            {addActivity &&
                <MonthlyActivityAddDialog
                    open={true}
                    year={Number(year)}
                    onOpenChange={setAddActivity}
                    mediaTypes={activeMediaTypes}
                    month={view === "year" ? undefined : Number(month)}
                />
            }

            {occurrencesActivity &&
                <YearlyActivityOccurrencesDialog
                    open={true}
                    activity={occurrencesActivity}
                    onSelect={handleOccurrenceSelect}
                    onOpenChange={() => setOccurrencesActivity(null)}
                />
            }
        </div>
    );
}
