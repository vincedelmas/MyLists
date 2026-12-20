import {cn} from "@/lib/utils/classnames";
import {useState, type ReactNode} from "react";
import {getThemeColor} from "@/lib/client/theme";
import type {MediaType} from "@/lib/utils/enums";
import {capitalize} from "@/lib/utils/formatting/text";
import {Button} from "@/lib/client/components/ui/button";
import {useBreakpoint} from "@/lib/client/hooks/use-breakpoint";
import {isActivityFilterActive} from "@/lib/utils/media/activity";
import {Sheet, SheetContent} from "@/lib/client/components/ui/sheet";
import {InfoPopover} from "@/lib/client/components/general/InfoPopover";
import type {MediaBrowseFilters} from "@/lib/schemas/media-browse.schema";
import {Popover, PopoverContent, PopoverTrigger} from "@/lib/client/components/ui/popover";
import type {BrowseFilterOptions, MediaFilterSearchSource} from "@/lib/types/media-list.types";
import {
    CLEARED_PERSONAL_COMMON_FILTERS,
    stripPersonalScopedFilters,
    type ScopedMediaFilterValues,
} from "@/lib/schemas/media-filters.schema";
import {isMultiValueMediaFilter, type MediaMetadataFilterKey} from "@/lib/media-definitions/definition.registry";
import {CalendarDays, Clock3, Flag, Layers3, ListFilter, Plus, SlidersHorizontal, Star, Tag} from "lucide-react";
import {PERSONAL_FLAG_FILTERS, ROLLING_DATE_FILTERS} from "@/lib/client/components/media/browse/media-browse.config";
import {
    ActivityView,
    FlagsView,
    RangeView,
    RollingDatesView,
    SearchFacetView,
    StaticFacetView,
    StatusView,
} from "@/lib/client/components/media/browse/MediaBrowseFilterViews";
import {
    FilterAsyncView,
    FilterCountBadge,
    FilterMediaTypePicker,
    FilterMenuRow,
    FilterOptionsError,
    FilterPanelHeader,
} from "@/lib/client/components/media/browse/FilterPrimitives";
import {
    type AdvancedBrowseFilters,
    countAdvancedBrowseFilters,
    countScopedMediaFilters,
    getMediaFilterDefinitions,
    mergeScopedMediaFilter,
    pickAdvancedBrowseFilters,
    scopeMediaFiltersToTypes,
} from "@/lib/client/components/media/browse/media-filter.utils";


type FilterFacetField = "tags" | "genres" | MediaMetadataFilterKey;


export type FilterMenuView =
    | { view: "menu" }
    | { view: "status" }
    | { view: "flags" }
    | { view: "activity" }
    | { view: "range" }
    | { view: "rolling" }
    | { view: "facet"; mediaType: MediaType; field: FilterFacetField };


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

    return {
        open,
        setOpen,
        activeCount,
        scopedFilters,
    };
};


interface MediaBrowseFilterMenuProps {
    open?: boolean;
    personal: boolean;
    activeCount?: number;
    isPending?: boolean;
    error?: Error | null;
    onRetry?: () => void;
    mode?: "popover" | "docked";
    view?: FilterMenuView;
    onViewChange?: (view: FilterMenuView) => void;
    allowHideCommon?: boolean;
    showActivityFilter?: boolean;
    onOpenChange?: (open: boolean) => void;
    searchSource: MediaFilterSearchSource;
    filters: MediaBrowseFilters & { hideCommon?: boolean };
    options: BrowseFilterOptions & { mediaTypes: readonly MediaType[] };
    onApply: (patch: Partial<AdvancedBrowseFilters>) => void | Promise<void>;
}


export const MediaBrowseFilterMenu = (props: MediaBrowseFilterMenuProps) => {
    const {
        open = true, onOpenChange, personal, activeCount = 0, isPending = false, error, onRetry,
        mode = "popover", view: controlledView, onViewChange,
        allowHideCommon = false, showActivityFilter = true, options, searchSource, filters, onApply,
    } = props;

    const isDocked = mode === "docked";
    const isMobile = useBreakpoint("sm");
    const { mediaTypes } = options;
    const [uncontrolledView, setUncontrolledView] = useState<FilterMenuView>({ view: "menu" });
    const view = controlledView ?? uncontrolledView;
    const setView = onViewChange ?? setUncontrolledView;

    const [selectedMenuType, setSelectedMenuType] = useState<MediaType | undefined>(mediaTypes[0]);
    const viewMediaType = view.view === "facet" ? view.mediaType : undefined;
    const activeMenuType = viewMediaType && mediaTypes.includes(viewMediaType)
        ? viewMediaType
        : selectedMenuType && mediaTypes.includes(selectedMenuType)
            ? selectedMenuType
            : mediaTypes[0];

    const isMulti = mediaTypes.length > 1;
    const advancedFilters = pickAdvancedBrowseFilters(filters);
    const hasActivitySection = personal && showActivityFilter;

    const hasLoadedTypeOptions = (mediaType: MediaType | undefined) => mediaType !== undefined
        && options.mediaFilters?.[mediaType] !== undefined;
    const hasLoadedOptions = Object.keys(options.mediaFilters ?? {}).length > 0;
    const isFatalError = Boolean(error) && !hasLoadedOptions;

    const close = isDocked ? undefined : () => {
        setView({ view: "menu" });
        onOpenChange?.(false);
    };

    const backToMenu = (mediaType?: MediaType) => {
        if (mediaType && mediaTypes.includes(mediaType)) {
            setSelectedMenuType(mediaType);
        }
        setView({ view: "menu" });
    };

    const handleOpenChange = (nextOpen: boolean, details?: { reason?: string; event?: Event; cancel?: () => void }) => {
        if (nextOpen) {
            onOpenChange?.(true);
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
        close?.();
    };

    const updateScoped = (mediaType: MediaType, patch: Parameters<typeof mergeScopedMediaFilter>[2]) => {
        void onApply({
            mediaFilters: mergeScopedMediaFilter(advancedFilters.mediaFilters, mediaType, patch),
        });
    };

    const resolveEffectiveView = (currentView: FilterMenuView): FilterMenuView => {
        if ((currentView.view === "status" || currentView.view === "flags" || currentView.view === "rolling") && !personal) {
            return { view: "menu" };
        }
        if (currentView.view === "status" && mediaTypes.length === 0) return { view: "menu" };
        if (currentView.view === "activity" && !hasActivitySection) return { view: "menu" };

        if (currentView.view === "facet") {
            if (!mediaTypes.includes(currentView.mediaType)) return { view: "menu" };
            if (currentView.field === "tags" && !personal) return { view: "menu" };
            if (currentView.field !== "tags" && currentView.field !== "genres") {
                const metaDef = getMediaFilterDefinitions(currentView.mediaType).find(def => def.key === currentView.field);
                if (!metaDef || (metaDef.personal && !personal)) return { view: "menu" };
            }
        }

        return currentView;
    };

    const renderCount = (count?: number) => count ? <FilterCountBadge>{count}</FilterCountBadge> : undefined;

    const renderBody = (): ReactNode => {
        if (!isDocked && !open) return null;
        const currentView = resolveEffectiveView(view);

        if (currentView.view === "menu") {
            const flagsCount = PERSONAL_FLAG_FILTERS.filter(row => advancedFilters[row.key] !== undefined).length
                + Number(allowHideCommon && !!advancedFilters.hideCommon);

            const rangeCount = Number(personal && (advancedFilters.minRating !== undefined || advancedFilters.maxRating !== undefined))
                + Number(advancedFilters.minReleaseYear !== undefined || advancedFilters.maxReleaseYear !== undefined);

            const rollingCount = personal
                ? ROLLING_DATE_FILTERS.filter(row => advancedFilters[row.key] !== undefined).length
                : 0;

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

            const rollingHint = [...new Set(ROLLING_DATE_FILTERS.map(row => row.field.toLowerCase()))].join(", ");

            return (
                <div className="flex min-h-0 flex-1 flex-col">
                    <FilterPanelHeader
                        onClose={close}
                        trailing={isDocked ? <span className="text-[11px] text-muted-foreground">Live rules</span> : undefined}
                    >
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

                    {isFatalError && <FilterOptionsError noun="filter options" onRetry={onRetry}/>}

                    <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-1.5 max-sm:gap-1 max-sm:p-3">
                        {isMulti &&
                            <span
                                className="px-2 pt-1 pb-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground max-sm:px-3 max-sm:pt-2 max-sm:pb-1 max-sm:text-xs">
                                Applies to all types
                            </span>
                        }

                        {personal &&
                            <FilterMenuRow
                                label="Status"
                                badge={renderCount(advancedFilters.status?.length)}
                                onClick={() => setView({ view: "status" })}
                                icon={<ListFilter className="text-muted-foreground"/>}
                            />
                        }

                        {personal &&
                            <FilterMenuRow
                                label="Flags"
                                hint={flagsHint}
                                badge={renderCount(flagsCount)}
                                onClick={() => setView({ view: "flags" })}
                                icon={<Flag className="text-muted-foreground"/>}
                            />
                        }

                        <FilterMenuRow
                            badge={renderCount(rangeCount)}
                            icon={<Star className="text-rating"/>}
                            onClick={() => setView({ view: "range" })}
                            label={personal ? "Rating & release year" : "Release year"}
                        />

                        {personal &&
                            <FilterMenuRow
                                label="Rolling dates"
                                hint={rollingHint}
                                badge={renderCount(rollingCount)}
                                icon={<Clock3 className="text-brand"/>}
                                onClick={() => setView({ view: "rolling" })}
                            />
                        }

                        {hasActivitySection &&
                            <FilterMenuRow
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

                        {activeMenuType &&
                            <>
                                <div className="my-1 border-t border-border/60 max-sm:my-2"/>
                                {isMulti &&
                                    <FilterMediaTypePicker
                                        value={activeMenuType}
                                        mediaTypes={mediaTypes}
                                        onChange={setSelectedMenuType}
                                        getCount={type => countScopedMediaFilters(advancedFilters.mediaFilters?.[type])}
                                    />
                                }

                                {personal &&
                                    <FilterMenuRow
                                        badge={renderCount(scoped.tags?.length)}
                                        icon={<Tag className="text-brand"/>}
                                        label={isMulti ? `${typeLabel} tags` : "Tags"}
                                        onClick={() => setView({ view: "facet", mediaType: activeMenuType, field: "tags" })}
                                    />
                                }

                                <FilterMenuRow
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
                                        <FilterMenuRow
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
            return (
                <StatusView
                    onClose={close}
                    mediaTypes={mediaTypes}
                    onBack={() => backToMenu()}
                    selected={advancedFilters.status}
                    onChange={status => void onApply({ status })}
                />
            );
        }

        if (currentView.view === "flags") {
            return (
                <FlagsView
                    onClose={close}
                    filters={advancedFilters}
                    onBack={() => backToMenu()}
                    allowHideCommon={allowHideCommon}
                    onApply={patch => void onApply(patch)}
                />
            );
        }

        if (currentView.view === "rolling") {
            return (
                <RollingDatesView
                    onClose={close}
                    filters={advancedFilters}
                    onBack={() => backToMenu()}
                    onApply={patch => void onApply(patch)}
                />
            );
        }

        if (currentView.view === "activity") {
            return (
                <ActivityView
                    onClose={close}
                    onBack={() => backToMenu()}
                    value={advancedFilters.activity}
                    availableYears={options.activityYears}
                    errorBanner={isFatalError ? <FilterOptionsError noun="activity years" onRetry={onRetry}/> : undefined}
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

        const metaDef = (field !== "tags" && field !== "genres")
            ? getMediaFilterDefinitions(mediaType).find(def => def.key === field)!
            : undefined;

        const title = metaDef ? metaDef.title : field === "tags" ? "Tags" : "Genres";
        const multiValue = metaDef ? isMultiValueMediaFilter(mediaType, metaDef.key) : true;
        const label = isMulti ? `${typeLabel} · ${title}` : title;
        const match = (field === "tags" ? scoped.tagsMatch : scoped.match?.[field]) ?? "any";
        const selected = (field === "tags" ? scoped.tags : field === "genres" ? scoped.genres : scoped[metaDef!.key]) ?? [];

        const facetProps = {
            label,
            match,
            onClose: close,
            selected,
            dotColor,
            isMobile,
            multiValue,
            onBack: onBackFromFacet,
            onChange: (values: string[]) => updateScoped(mediaType, { [field]: values.length ? values : undefined }),
            onReset: () => updateScoped(mediaType, field === "tags" ? { tags: undefined, tagsMatch: undefined } : { [field]: undefined }),
            onMatchChange: multiValue
                ? (mode: "any" | "all") => updateScoped(mediaType, field === "tags"
                    ? { tagsMatch: mode }
                    : { match: { ...scoped.match, [field]: mode } })
                : undefined,
        };

        if (metaDef?.type === "search") {
            return (
                <SearchFacetView
                    key={`${mediaType}.${field}`}
                    field={metaDef.key}
                    mediaType={mediaType}
                    source={searchSource}
                    {...facetProps}
                />
            );
        }

        if (!facetTypeLoaded && (Boolean(error) || isPending)) {
            return (
                <FilterAsyncView
                    label={label}
                    onClose={close}
                    onRetry={onRetry}
                    dotColor={dotColor}
                    error={Boolean(error)}
                    onBack={onBackFromFacet}
                    noun={title.toLowerCase()}
                />
            );
        }

        return (
            <StaticFacetView
                key={`${mediaType}.${field}`}
                renderLabel={metaDef?.render}
                options={typeOptions[field] ?? []}
                {...facetProps}
            />
        );
    };

    if (isDocked) {
        return (
            <div
                aria-label="Rule filters"
                className="flex min-w-0 flex-col overflow-hidden rounded-xl bg-card text-card-foreground ring-1 ring-foreground/10"
            >
                {renderBody()}
            </div>
        );
    }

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
                    onClick={() => (open ? close?.() : onOpenChange?.(true))}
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
                        className="gap-0 p-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] data-[side=left]:w-full
                        data-[side=left]:border-r-0"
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
