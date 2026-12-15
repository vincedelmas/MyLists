import {cn} from "@/lib/utils/classnames";
import {useState, type ReactNode} from "react";
import {getThemeColor} from "@/lib/client/theme";
import {MediaType, Status} from "@/lib/utils/enums";
import {capitalize} from "@/lib/utils/formatting/text";
import {Badge} from "@/lib/client/components/ui/badge";
import {Button} from "@/lib/client/components/ui/button";
import {Spinner} from "@/lib/client/components/ui/spinner";
import {useBreakpoint} from "@/lib/client/hooks/use-breakpoint";
import {isActivityFilterActive} from "@/lib/utils/media/activity";
import {Sheet, SheetContent} from "@/lib/client/components/ui/sheet";
import {InfoPopover} from "@/lib/client/components/general/InfoPopover";
import {Alert, AlertDescription} from "@/lib/client/components/ui/alert";
import type {MediaBrowseFilters} from "@/lib/schemas/media-browse.schema";
import {MainThemeIcon} from "@/lib/client/components/general/MainIcons";
import {ToggleGroup, ToggleGroupItem} from "@/lib/client/components/ui/toggle-group";
import {Popover, PopoverContent, PopoverTrigger} from "@/lib/client/components/ui/popover";
import type {BrowseFilterOptions, MediaFilterSearchSource} from "@/lib/types/media-list.types";
import {stripPersonalScopedFilters, type ScopedMediaFieldKey, type ScopedMediaFilterValues} from "@/lib/schemas/media-filters.schema";
import {isMultiValueMediaFilter, type MediaMetadataFilterKey} from "@/lib/media-definitions/definition.registry";
import {CalendarDays, ChevronRight, Flag, Layers3, ListFilter, Plus, SlidersHorizontal, Star, Tag} from "lucide-react";
import {getAvailableMediaStatuses, PERSONAL_FLAG_FILTERS} from "@/lib/client/components/media/browse/media-browse.config";
import {ActivityView, RangeView, SearchFacetView, StaticFacetView} from "@/lib/client/components/media/browse/MediaBrowseFilterViews";
import {FilterOptionRow, FilterPanelHeader, PopoverResetFooter} from "@/lib/client/components/media/browse/FilterPrimitives";
import {
    type AdvancedBrowseFilters,
    CLEARED_PERSONAL_COMMON_FILTERS,
    countAdvancedBrowseFilters,
    countScopedMediaFilters,
    getMediaFilterDefinitions,
    mergeScopedMediaFilter,
    pickAdvancedBrowseFilters,
    removeMediaBrowseFilter,
    scopeMediaFiltersToTypes,
    updateScopedFieldMatch,
    type MediaBrowseFilterKey,
    type MediaBrowseFilterScope,
} from "@/lib/client/components/media/browse/media-filter.utils";


type FilterFacetField = "tags" | "genres" | MediaMetadataFilterKey;


type FilterPopoverView =
    | { view: "menu" }
    | { view: "status" }
    | { view: "flags" }
    | { view: "activity" }
    | { view: "range" }
    | { view: "facet"; mediaType: MediaType; field: FilterFacetField };


const FilterCountBadge = ({ children, className }: { children: ReactNode; className?: string }) => (
    <Badge
        variant="secondary"
        className={cn(
            "h-auto border-0 bg-brand/15 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums leading-none text-brand " +
            "max-sm:px-2 max-sm:py-0.5 max-sm:text-xs",
            className,
        )}
    >
        {children}
    </Badge>
);


interface UseBrowseFiltersOptions<TFilters extends MediaBrowseFilters & { hideCommon?: boolean }> {
    filters: TFilters;
    personal?: boolean;
    includeStatus?: boolean;
    allowHideCommon?: boolean;
    scopeTypes?: readonly MediaType[];
}


export const useBrowseFilters = <TFilters extends MediaBrowseFilters & { hideCommon?: boolean }>(
    options: UseBrowseFiltersOptions<TFilters>,
) => {
    const { filters, personal = true, includeStatus = false, allowHideCommon = false, scopeTypes } = options;
    const [open, setOpen] = useState(false);

    const scopedMediaFilters = scopeTypes !== undefined
        ? scopeMediaFiltersToTypes(filters.mediaFilters, scopeTypes)
        : filters.mediaFilters;

    const scopedFilters: TFilters = {
        ...filters,
        ...(!personal && CLEARED_PERSONAL_COMMON_FILTERS),
        ...((scopeTypes !== undefined || !personal) && {
            mediaFilters: personal ? scopedMediaFilters : stripPersonalScopedFilters(scopedMediaFilters),
        }),
        ...(!allowHideCommon && filters.hideCommon !== undefined && { hideCommon: undefined }),
    };

    const activeCount = countAdvancedBrowseFilters(scopedFilters, { includeStatus, personal, allowHideCommon });
    const removeFilter = (key: MediaBrowseFilterKey, scope?: MediaBrowseFilterScope) => {
        return removeMediaBrowseFilter(scopedFilters, key, scope);
    };

    return {
        open,
        setOpen,
        activeCount,
        removeFilter,
        scopedFilters,
    };
};


const MenuRow = ({ label, hint, icon, badge, onClick }: {
    label: string;
    hint?: string;
    icon: ReactNode;
    badge?: ReactNode;
    onClick: () => void;
}) => (
    <button
        type="button"
        onClick={onClick}
        className="flex h-8 w-full shrink-0 items-center justify-between gap-2 rounded-md px-2 text-left text-xs
        transition-colors hover:bg-muted/60 outline-none focus-visible:ring-2 focus-visible:ring-ring
        max-sm:h-12 max-sm:gap-3 max-sm:rounded-lg max-sm:px-3 max-sm:text-base"
    >
        <span className="flex min-w-0 items-center gap-2 max-sm:gap-3 [&_svg]:size-3.5 [&_svg]:shrink-0 max-sm:[&_svg]:size-5">
            {icon}
            <span className="truncate font-medium text-foreground">{label}</span>
            {hint && <span className="truncate text-[11px] text-muted-foreground max-sm:text-xs">{hint}</span>}
        </span>
        <span className="flex shrink-0 items-center gap-1 max-sm:gap-2">
            {badge}
            <ChevronRight className="size-3.5 text-muted-foreground max-sm:size-5"/>
        </span>
    </button>
);


interface MediaBrowseFilterMenuProps {
    open: boolean;
    personal: boolean;
    activeCount?: number;
    isPending?: boolean;
    error?: Error | null;
    onRetry?: () => void;
    allowHideCommon?: boolean;
    showActivityFilter?: boolean;
    onOpenChange: (open: boolean) => void;
    searchSource: MediaFilterSearchSource;
    filters: MediaBrowseFilters & { hideCommon?: boolean };
    options: BrowseFilterOptions & { mediaTypes: readonly MediaType[] };
    onApply: (patch: Partial<AdvancedBrowseFilters>) => void | Promise<void>;
}


export const MediaBrowseFilterMenu = (props: MediaBrowseFilterMenuProps) => {
    const {
        open, onOpenChange, personal, activeCount = 0, isPending = false, error, onRetry,
        allowHideCommon = false, showActivityFilter = true, options, searchSource, filters, onApply,
    } = props;

    const isMobile = useBreakpoint("sm");
    const { mediaTypes } = options;
    const [view, setView] = useState<FilterPopoverView>({ view: "menu" });
    const [selectedMenuType, setSelectedMenuType] = useState<MediaType | undefined>(mediaTypes[0]);
    const activeMenuType = selectedMenuType && mediaTypes.includes(selectedMenuType) ? selectedMenuType : mediaTypes[0];

    const isMulti = mediaTypes.length > 1;
    const advancedFilters = pickAdvancedBrowseFilters(filters);
    const hasActivitySection = personal && showActivityFilter;

    const hasLoadedTypeOptions = (mediaType: MediaType | undefined) => mediaType !== undefined
        && options.mediaFilters?.[mediaType] !== undefined;
    const hasLoadedOptions = Object.keys(options.mediaFilters ?? {}).length > 0;
    const isFatalError = Boolean(error) && !hasLoadedOptions;

    const close = () => {
        setView({ view: "menu" });
        onOpenChange(false);
    };

    const backToMenu = (mediaType?: MediaType) => {
        if (mediaType && mediaTypes.includes(mediaType)) {
            setSelectedMenuType(mediaType);
        }
        setView({ view: "menu" });
    };

    const renderOptionsError = (noun: string) => (
        <div className="p-2.5 max-sm:p-4">
            <Alert variant="destructive">
                <AlertDescription className="flex items-center justify-between gap-2 text-xs max-sm:text-sm">
                    <span>Couldn’t load {noun}.</span>
                    {onRetry &&
                        <Button type="button" variant="ghost" size="xs" onClick={onRetry} className="max-sm:h-9 max-sm:px-3 max-sm:text-sm">
                            Retry
                        </Button>
                    }
                </AlertDescription>
            </Alert>
        </div>
    );

    const handleOpenChange = (nextOpen: boolean, details?: { reason?: string; event?: Event; cancel?: () => void }) => {
        if (nextOpen) {
            onOpenChange(true);
            return;
        }
        if (details?.reason === "escape-key" && details.event?.defaultPrevented) {
            details.cancel?.();
            return;
        }
        if (details?.reason === "outside-press") {
            const target = details.event?.target;
            if (target instanceof Element && target.closest("[data-slot='popover-content']")) {
                details.cancel?.();
                return;
            }
        }
        close();
    };

    const updateScoped = (mediaType: MediaType, patch: Parameters<typeof mergeScopedMediaFilter>[2]) => {
        void onApply({
            mediaFilters: mergeScopedMediaFilter(advancedFilters.mediaFilters, mediaType, patch),
        });
    };

    const resolveEffectiveView = (view: FilterPopoverView): FilterPopoverView => {
        if ((view.view === "status" || view.view === "flags") && !personal) return { view: "menu" };
        if (view.view === "activity" && !hasActivitySection) return { view: "menu" };

        if (view.view === "facet") {
            if (!mediaTypes.includes(view.mediaType)) return { view: "menu" };
            if (view.field === "tags" && !personal) return { view: "menu" };
            if (view.field !== "tags" && view.field !== "genres") {
                const metaDef = getMediaFilterDefinitions(view.mediaType).find(def => def.key === view.field);
                if (!metaDef || (metaDef.personal && !personal)) return { view: "menu" };
            }
        }

        return view;
    };

    const renderCount = (count?: number) => count ? <FilterCountBadge>{count}</FilterCountBadge> : undefined;

    const renderBody = (): ReactNode => {
        if (!open) return null;
        const currentView = resolveEffectiveView(view);

        if (currentView.view === "menu") {
            const flagsCount = PERSONAL_FLAG_FILTERS.filter(row => advancedFilters[row.key] === true).length
                + Number(allowHideCommon && !!advancedFilters.hideCommon);

            const rangeCount = Number(personal && (advancedFilters.minRating !== undefined || advancedFilters.maxRating !== undefined))
                + Number(advancedFilters.minReleaseYear !== undefined || advancedFilters.maxReleaseYear !== undefined);

            const activityActive = hasActivitySection && isActivityFilterActive(advancedFilters.activity);
            const scoped: ScopedMediaFilterValues = activeMenuType ? (advancedFilters.mediaFilters?.[activeMenuType] ?? {}) : {};
            const typeOptions = activeMenuType ? (options.mediaFilters?.[activeMenuType] ?? {}) : {};
            const typeLabel = activeMenuType ? capitalize(activeMenuType) : "";
            const metadataDefs = activeMenuType ? getMediaFilterDefinitions(activeMenuType) : [];
            const menuTypeLoaded = hasLoadedTypeOptions(activeMenuType);

            const flagsHint = [
                ...PERSONAL_FLAG_FILTERS.map(row => row.field.toLowerCase()),
                ...(allowHideCommon ? ["comparison"] : []),
            ].join(", ");

            return (
                <div className="flex min-h-0 flex-1 flex-col">
                    <FilterPanelHeader onClose={close}>
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground max-sm:gap-2 max-sm:text-base">
                            <ListFilter className="size-3.5 text-brand max-sm:size-5"/>
                            <span>Filter by…</span>
                            <InfoPopover label="How filters work" title="How filters combine" align="start" iconClassName="max-sm:size-4.5">
                                <div className="mt-2 flex flex-col gap-2.5 text-xs leading-relaxed text-muted-foreground max-sm:text-sm">
                                    <div className="flex gap-2.5">
                                        <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-brand"/>
                                        <p>
                                            <span className="font-medium text-foreground">Different fields:</span> combined with{" "}
                                            <strong className="text-foreground">AND</strong>.
                                        </p>
                                    </div>
                                    <div className="flex gap-2.5">
                                        <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-info"/>
                                        <p>
                                            <span className="font-medium text-foreground">Within a field:</span> matches{" "}
                                            <strong className="text-foreground">Any (OR)</strong> by default. Switch multi-value fields like tags or genres to{" "}
                                            <strong className="text-foreground">All (AND)</strong> inside the filter.
                                        </p>
                                    </div>
                                    <div className="flex gap-2.5">
                                        <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-muted-foreground"/>
                                        <p>
                                            <span className="font-medium text-foreground">Live updates:</span> changes apply immediately as you pick them.
                                        </p>
                                    </div>
                                </div>
                            </InfoPopover>
                        </div>
                    </FilterPanelHeader>

                    {isFatalError && renderOptionsError("filter options")}

                    <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-1.5 max-sm:gap-1 max-sm:p-3">
                        {isMulti &&
                            <span className="px-2 pt-1 pb-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground max-sm:px-3 max-sm:pt-2 max-sm:pb-1 max-sm:text-xs">
                                Applies to all types
                            </span>
                        }

                        {personal &&
                            <MenuRow
                                label="Status"
                                badge={renderCount(advancedFilters.status?.length)}
                                onClick={() => setView({ view: "status" })}
                                icon={<ListFilter className="text-muted-foreground"/>}
                            />
                        }

                        {personal &&
                            <MenuRow
                                label="Flags"
                                hint={flagsHint}
                                badge={renderCount(flagsCount)}
                                onClick={() => setView({ view: "flags" })}
                                icon={<Flag className="text-muted-foreground"/>}
                            />
                        }

                        {hasActivitySection &&
                            <MenuRow
                                label="Activity"
                                icon={<CalendarDays className="text-info"/>}
                                onClick={() => setView({ view: "activity" })}
                                badge={activityActive ?
                                    <FilterCountBadge>
                                        {advancedFilters.activity?.year ?? "Active"}
                                    </FilterCountBadge>
                                    : undefined
                                }
                            />
                        }

                        <MenuRow
                            badge={renderCount(rangeCount)}
                            icon={<Star className="text-rating"/>}
                            onClick={() => setView({ view: "range" })}
                            label={personal ? "Rating & release year" : "Release year"}
                        />

                        {activeMenuType &&
                            <>
                                <div className="my-1 border-t border-border/60 max-sm:my-2"/>
                                {isMulti &&
                                    <>
                                        <span className="px-2 pt-1 pb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground max-sm:px-3 max-sm:pt-2 max-sm:pb-1.5 max-sm:text-xs">
                                            Scoped by media type
                                        </span>
                                        <ToggleGroup
                                            size="sm"
                                            variant="brand"
                                            value={[activeMenuType]}
                                            aria-label="Filter media type"
                                            className="grid w-full grid-cols-2 gap-1 px-1 pb-1.5 max-sm:gap-2 max-sm:px-0 max-sm:pb-2"
                                            onValueChange={vals => vals[0] && setSelectedMenuType(vals[0] as MediaType)}
                                        >
                                            {mediaTypes.map(type => {
                                                const count = countScopedMediaFilters(advancedFilters.mediaFilters?.[type]);
                                                return (
                                                    <ToggleGroupItem
                                                        key={type}
                                                        value={type}
                                                        aria-label={`${capitalize(type)} filters`}
                                                        className="h-7 min-w-0 justify-start gap-1.5 rounded-md border-border/70 px-2 text-xs
                                                        font-medium hover:bg-muted/50 hover:text-foreground aria-pressed:border-brand/45
                                                        aria-pressed:bg-brand/10 aria-pressed:text-foreground
                                                        max-sm:h-11 max-sm:gap-2 max-sm:rounded-lg max-sm:px-3 max-sm:text-sm"
                                                    >
                                                        <MainThemeIcon type={type} className="size-3.5 max-sm:size-4"/>
                                                        <span className="truncate capitalize">{type}</span>
                                                        {count > 0 && <FilterCountBadge className="ml-auto">{count}</FilterCountBadge>}
                                                    </ToggleGroupItem>
                                                );
                                            })}
                                        </ToggleGroup>
                                    </>
                                }

                                {personal &&
                                    <MenuRow
                                        badge={renderCount(scoped.tags?.length)}
                                        icon={<Tag className="text-brand"/>}
                                        label={isMulti ? `${typeLabel} tags` : "Tags"}
                                        onClick={() => setView({ view: "facet", mediaType: activeMenuType, field: "tags" })}
                                    />
                                }

                                <MenuRow
                                    badge={renderCount(scoped.genres?.length)}
                                    label={isMulti ? `${typeLabel} genres` : "Genres"}
                                    icon={<Layers3 className="text-muted-foreground"/>}
                                    onClick={() => setView({ view: "facet", mediaType: activeMenuType, field: "genres" })}
                                />

                                {metadataDefs.map(def => {
                                    if (def.personal && !personal) return null;

                                    const count = scoped[def.key]?.length ?? 0;
                                    const rawOptions = typeOptions[def.key];
                                    if (def.type === "checkbox" && menuTypeLoaded && !rawOptions?.length && count === 0) {
                                        return null;
                                    }

                                    return (
                                        <MenuRow
                                            key={def.key}
                                            badge={renderCount(count)}
                                            icon={<SlidersHorizontal className="text-muted-foreground"/>}
                                            label={isMulti ? `${typeLabel} ${def.title.toLowerCase()}` : def.title}
                                            onClick={() => setView({ view: "facet", mediaType: activeMenuType, field: def.key })}
                                        />
                                    );
                                })}
                            </>
                        }
                    </div>
                </div>
            );
        }

        if (currentView.view === "status") {
            const selectedStatuses = advancedFilters.status ?? [];
            const items = [...new Set([...getAvailableMediaStatuses(mediaTypes), ...selectedStatuses])];

            const toggleStatus = (status: Status) => {
                const next = selectedStatuses.includes(status)
                    ? selectedStatuses.filter(s => s !== status)
                    : [...selectedStatuses, status];
                void onApply({ status: next.length ? next : undefined });
            };

            return (
                <div className="flex min-h-0 flex-1 flex-col">
                    <FilterPanelHeader label="Status" onBack={() => backToMenu()} onClose={close}/>
                    <div className="scrollbar-thin flex flex-col gap-0.5 overflow-y-auto p-1.5 max-sm:min-h-0 max-sm:flex-1 max-sm:gap-1 max-sm:p-3 sm:max-h-64">
                        {items.map(status =>
                            <FilterOptionRow
                                key={status}
                                checkboxRole
                                label={status}
                                dotColor={getThemeColor(status)}
                                onToggle={() => toggleStatus(status)}
                                checked={selectedStatuses.includes(status)}
                            />
                        )}
                    </div>
                    <PopoverResetFooter
                        hasActive={selectedStatuses.length > 0}
                        onReset={() => void onApply({ status: undefined })}
                    />
                </div>
            );
        }

        if (currentView.view === "flags") {
            const hasFlags = PERSONAL_FLAG_FILTERS.some(row => advancedFilters[row.key] === true)
                || (allowHideCommon && Boolean(advancedFilters.hideCommon));

            return (
                <div className="flex min-h-0 flex-1 flex-col">
                    <FilterPanelHeader label="Flags" onBack={() => backToMenu()} onClose={close}/>
                    <div className="scrollbar-thin flex flex-col gap-0.5 overflow-y-auto p-1.5 max-sm:min-h-0 max-sm:flex-1 max-sm:gap-1 max-sm:p-3">
                        {PERSONAL_FLAG_FILTERS.map(row => {
                            const checked = advancedFilters[row.key] === true;
                            return (
                                <FilterOptionRow
                                    key={row.key}
                                    checkboxRole
                                    className="h-9"
                                    label={row.label}
                                    checked={checked}
                                    onToggle={() => void onApply({ [row.key]: checked ? undefined : true })}
                                />
                            );
                        })}

                        {allowHideCommon &&
                            <div className="mt-1 border-t border-border/50 pt-1 max-sm:mt-2 max-sm:pt-2">
                                <FilterOptionRow
                                    checkboxRole
                                    className="h-9"
                                    label="Hide titles already in my list"
                                    checked={Boolean(advancedFilters.hideCommon)}
                                    onToggle={() => void onApply({ hideCommon: advancedFilters.hideCommon ? undefined : true })}
                                />
                            </div>
                        }
                    </div>
                    <PopoverResetFooter
                        hasActive={hasFlags}
                        onReset={() => void onApply({ comment: undefined, favorite: undefined, hideCommon: undefined })}
                    />
                </div>
            );
        }

        if (currentView.view === "activity") {
            return (
                <ActivityView
                    onClose={close}
                    onBack={() => backToMenu()}
                    value={advancedFilters.activity}
                    availableYears={options.activityYears}
                    errorBanner={isFatalError ? renderOptionsError("activity years") : undefined}
                    onApply={activity => void onApply({ activity })}
                />
            );
        }

        if (currentView.view === "range") {
            return (
                <RangeView
                    onClose={close}
                    showRating={personal}
                    filters={advancedFilters}
                    onBack={() => backToMenu()}
                    onApply={patch => void onApply(patch)}
                />
            );
        }

        const { mediaType, field } = currentView;
        const typeLabel = capitalize(mediaType);
        const dotColor = isMulti ? getThemeColor(mediaType) : undefined;
        const scoped: ScopedMediaFilterValues = advancedFilters.mediaFilters?.[mediaType] ?? {};
        const typeOptions = options.mediaFilters?.[mediaType] ?? {};
        const facetTypeLoaded = hasLoadedTypeOptions(mediaType);
        const onBackFromFacet = () => backToMenu(mediaType);

        const renderAsyncState = (label: string, noun: string) => {
            const facetError = Boolean(error) && !facetTypeLoaded;
            const facetLoading = isPending && !facetTypeLoaded;
            if (!facetError && !facetLoading) return null;

            return (
                <div className="flex min-h-0 flex-1 flex-col">
                    <FilterPanelHeader label={label} onClose={close} dotColor={dotColor} onBack={onBackFromFacet}/>
                    {facetError ?
                        renderOptionsError(noun)
                        :
                        <div role="status" className="flex flex-1 items-center justify-center py-14">
                            <Spinner className="size-6 max-sm:size-8"/>
                        </div>
                    }
                </div>
            );
        };

        const createFieldHandlers = (scopedField: ScopedMediaFieldKey, multiValue: boolean) => ({
            onMatchChange: multiValue
                ? (mode: "any" | "all") => updateScoped(mediaType, updateScopedFieldMatch(scoped, scopedField, mode))
                : undefined,
            onChange: (selected: string[]) => updateScoped(mediaType, {
                [scopedField]: selected.length ? selected : undefined,
            }),
            onReset: () => updateScoped(mediaType, { [scopedField]: undefined }),
        });

        if (field === "tags") {
            const label = isMulti ? `${typeLabel} · Tags` : "Tags";
            const pendingOrError = renderAsyncState(label, "tags");
            if (pendingOrError) return pendingOrError;

            return (
                <StaticFacetView
                    label={label}
                    onClose={close}
                    multiValue={true}
                    dotColor={dotColor}
                    isMobile={isMobile}
                    onBack={onBackFromFacet}
                    key={`${mediaType}.tags`}
                    selected={scoped.tags ?? []}
                    options={typeOptions.tags ?? []}
                    match={scoped.tagsMatch ?? "any"}
                    onReset={() => updateScoped(mediaType, { tags: undefined, tagsMatch: undefined })}
                    onMatchChange={tagsMatch => updateScoped(mediaType, { tagsMatch })}
                    onChange={tags => updateScoped(mediaType, { tags: tags.length ? tags : undefined })}
                />
            );
        }

        if (field === "genres") {
            const label = isMulti ? `${typeLabel} · Genres` : "Genres";
            const pendingOrError = renderAsyncState(label, "genres");
            if (pendingOrError) return pendingOrError;

            return (
                <StaticFacetView
                    label={label}
                    onClose={close}
                    multiValue={true}
                    dotColor={dotColor}
                    isMobile={isMobile}
                    onBack={onBackFromFacet}
                    key={`${mediaType}.genres`}
                    selected={scoped.genres ?? []}
                    options={typeOptions.genres ?? []}
                    match={scoped.match?.genres ?? "any"}
                    {...createFieldHandlers("genres", true)}
                />
            );
        }

        const metaDef = getMediaFilterDefinitions(mediaType).find(def => def.key === field)!;
        const label = isMulti ? `${typeLabel} · ${metaDef.title}` : metaDef.title;
        const multiValue = isMultiValueMediaFilter(mediaType, metaDef.key);
        const handlers = createFieldHandlers(metaDef.key, multiValue);
        const selected = scoped[metaDef.key] ?? [];
        const match = scoped.match?.[metaDef.key] ?? "any";

        if (metaDef.type === "search") {
            return (
                <SearchFacetView
                    label={label}
                    match={match}
                    onClose={close}
                    selected={selected}
                    dotColor={dotColor}
                    isMobile={isMobile}
                    field={metaDef.key}
                    mediaType={mediaType}
                    source={searchSource}
                    multiValue={multiValue}
                    onBack={onBackFromFacet}
                    key={`${mediaType}.${metaDef.key}`}
                    {...handlers}
                />
            );
        }

        const pendingOrError = renderAsyncState(label, metaDef.title.toLowerCase());
        if (pendingOrError) return pendingOrError;

        return (
            <StaticFacetView
                label={label}
                match={match}
                onClose={close}
                selected={selected}
                dotColor={dotColor}
                isMobile={isMobile}
                multiValue={multiValue}
                onBack={onBackFromFacet}
                renderLabel={metaDef.render}
                key={`${mediaType}.${metaDef.key}`}
                options={typeOptions[metaDef.key] ?? []}
                {...handlers}
            />
        );
    };

    const triggerContent = (
        <>
            <Plus data-icon="inline-start"/>
            Filter
            {activeCount > 0 &&
                <FilterCountBadge className="ml-0.5 min-w-5 text-[11px]">
                    {activeCount}
                </FilterCountBadge>
            }
        </>
    );

    if (isMobile) {
        return (
            <>
                <Button
                    type="button"
                    variant="outline"
                    aria-expanded={open}
                    onClick={() => (open ? close() : onOpenChange(true))}
                    className={cn(
                        "h-10 px-3.5",
                        open && "border-brand/45 bg-brand/10 text-brand hover:bg-brand/15 hover:text-brand",
                    )}
                >
                    {triggerContent}
                </Button>
                <Sheet open={open} onOpenChange={handleOpenChange}>
                    <SheetContent
                        side="left"
                        showCloseButton={false}
                        className="gap-0 p-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] data-[side=left]:w-full data-[side=left]:border-r-0"
                    >
                        {renderBody()}
                    </SheetContent>
                </Sheet>
            </>
        );
    }

    return (
        <Popover open={open} onOpenChange={handleOpenChange}>
            <PopoverTrigger
                render={
                    <Button
                        type="button"
                        variant="outline"
                        aria-expanded={open}
                        title={open ? "Close filters" : "Add filter"}
                        className={cn(open && "border-brand/45 bg-brand/10 text-brand hover:bg-brand/15 hover:text-brand")}
                    />
                }
            >
                {triggerContent}
            </PopoverTrigger>
            <PopoverContent
                align="end"
                side="bottom"
                sideOffset={6}
                className="w-80 gap-0 overflow-hidden p-0"
            >
                {renderBody()}
            </PopoverContent>
        </Popover>
    );
};
