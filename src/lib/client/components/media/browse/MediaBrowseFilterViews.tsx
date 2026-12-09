import {cn} from "@/lib/utils/classnames";
import {useQuery} from "@tanstack/react-query";
import {type ReactNode, useId, useState} from "react";
import type {MediaType} from "@/lib/utils/enums";
import {Input} from "@/lib/client/components/ui/input";
import {Spinner} from "@/lib/client/components/ui/spinner";
import {isActivityFilterActive} from "@/lib/utils/media/activity";
import {useSyncedDraft} from "@/lib/client/hooks/use-synced-draft";
import {useDebounce, useDebounceCallback} from "@/lib/client/hooks/use-debounce";
import {SearchInput} from "@/lib/client/components/general/SearchInput";
import {Field, FieldDescription, FieldError, FieldLabel} from "@/lib/client/components/ui/field";
import {ToggleGroup, ToggleGroupItem} from "@/lib/client/components/ui/toggle-group";
import type {NameObj} from "@/lib/types/media-common.types";
import type {MediaFilterSearchSource} from "@/lib/types/media-list.types";
import type {MediaMetadataFilterKey} from "@/lib/media-definitions/definition.registry";
import {searchMediaFilterOptions} from "@/lib/client/components/media/browse/filter-search";
import {mediaFilterSearchOptions} from "@/lib/client/react-query/query-options/media.options";
import {MAX_MEDIA_FILTER_VALUES, MEDIA_FILTER_NAME_MAX_LENGTH, MEDIA_RATING_MAX, MEDIA_RATING_MIN} from "@/lib/utils/constants";
import {mediaRangeFilterSchema, type MediaActivityFilter, type MediaFilterMatch} from "@/lib/schemas/media-filters.schema";
import {type AdvancedBrowseFilters, parseOptionalNumber, toggleFacetValue} from "@/lib/client/components/media/browse/media-filter.utils";
import {
    ActivityMonthInputs,
    FilterOptionRow,
    PopoverBackHeader,
    PopoverResetFooter,
    useActivityFilterState,
} from "@/lib/client/components/media/browse/FilterPrimitives";


const SEGMENT_BRAND_CLASS = "h-6 px-2 text-[11px] text-muted-foreground aria-pressed:border-brand/45 aria-pressed:bg-brand/12 " +
    "aria-pressed:text-brand";


interface FacetLogicFooterProps {
    label: string;
    hasActive: boolean;
    multiValue: boolean;
    onReset: () => void;
    match: MediaFilterMatch;
    onMatchChange?: (match: MediaFilterMatch) => void;
}


const FacetLogicFooter = ({ label, multiValue, match, hasActive, onMatchChange, onReset }: FacetLogicFooterProps) => (
    <PopoverResetFooter
        onReset={onReset}
        hasActive={hasActive}
        leading={multiValue && onMatchChange ?
            <div className="flex items-center gap-2">
                <span className="text-[11px] text-muted-foreground">Match</span>
                <ToggleGroup
                    size="sm"
                    spacing={0}
                    value={[match]}
                    variant="outline"
                    disabled={!hasActive}
                    aria-label={`${label} matching mode`}
                    onValueChange={vals => vals[0] && onMatchChange(vals[0] as MediaFilterMatch)}
                >
                    <ToggleGroupItem value="any" className={SEGMENT_BRAND_CLASS}>
                        Any (OR)
                    </ToggleGroupItem>
                    <ToggleGroupItem value="all" className={SEGMENT_BRAND_CLASS}>
                        All (AND)
                    </ToggleGroupItem>
                </ToggleGroup>
            </div>
            : undefined
        }
    />
);


interface StaticFacetViewProps {
    label: string;
    dotColor?: string;
    isMobile: boolean;
    selected: string[];
    onBack: () => void;
    multiValue: boolean;
    onClose: () => void;
    onReset: () => void;
    match: MediaFilterMatch;
    options: readonly NameObj[];
    renderLabel?: (value: string) => string;
    onChange: (selected: string[]) => void;
    onMatchChange?: (match: MediaFilterMatch) => void;
}


export const StaticFacetView = (props: StaticFacetViewProps) => {
    const {
        label, dotColor, isMobile, selected, multiValue, match,
        renderLabel, options, onBack, onClose, onChange, onMatchChange, onReset,
    } = props;

    const [search, setSearch] = useState("");
    const formatName = (val: string) => renderLabel ? renderLabel(val) : val;

    const allNames = [...new Set([...options.map(opt => opt.name), ...selected])]
        .sort((a, b) => formatName(a).localeCompare(formatName(b)));
    const visible = searchMediaFilterOptions(allNames, search, renderLabel);
    const atLimit = selected.length >= MAX_MEDIA_FILTER_VALUES;

    const handleToggle = (value: string) => {
        const next = toggleFacetValue(selected, value);
        if (next) onChange(next);
    };

    return (
        <div className="flex min-h-0 flex-1 flex-col">
            <PopoverBackHeader label={label} onBack={onBack} onClose={onClose} dotColor={dotColor}/>

            <div className="shrink-0 border-b border-border/50 px-2.5 py-2.5">
                <SearchInput
                    value={search}
                    autoFocus={!isMobile}
                    onChange={ev => setSearch(ev.target.value)}
                    aria-label={`Search ${label.toLowerCase()}`}
                    placeholder={`Search ${label.toLowerCase()}...`}
                />
            </div>

            <div
                role="group"
                aria-label={label}
                className={cn(
                    "scrollbar-thin flex flex-col gap-0.5 overflow-y-auto overscroll-contain p-1.5",
                    isMobile ? "min-h-0 flex-1" : "h-64",
                )}
            >
                {visible.length === 0 ?
                    <p className="py-10 text-center text-xs text-muted-foreground">
                        {search ? `No matching ${label.toLowerCase()}.` : `No ${label.toLowerCase()} available.`}
                    </p>
                    :
                    visible.map(value => {
                        const checked = selected.includes(value);
                        return (
                            <FilterOptionRow
                                key={value}
                                checkboxRole
                                checked={checked}
                                label={formatName(value)}
                                disabled={!checked && atLimit}
                                onToggle={() => handleToggle(value)}
                            />
                        );
                    })
                }
            </div>

            {atLimit &&
                <p className="shrink-0 px-2.5 pb-1.5 text-[11px] text-muted-foreground">
                    Up to {MAX_MEDIA_FILTER_VALUES} items.
                </p>
            }

            <FacetLogicFooter
                label={label}
                match={match}
                onReset={onReset}
                multiValue={multiValue}
                onMatchChange={onMatchChange}
                hasActive={selected.length > 0}
            />
        </div>
    );
};


interface SearchFacetViewProps {
    label: string;
    dotColor?: string;
    isMobile: boolean;
    selected: string[];
    onBack: () => void;
    onClose: () => void;
    multiValue: boolean;
    onReset: () => void;
    mediaType: MediaType;
    match: MediaFilterMatch;
    field: MediaMetadataFilterKey;
    source: MediaFilterSearchSource;
    onChange: (selected: string[]) => void;
    onMatchChange?: (match: MediaFilterMatch) => void;
}


export const SearchFacetView = (props: SearchFacetViewProps) => {
    const {
        label, dotColor, isMobile, selected, multiValue, mediaType,
        match, field, source, onBack, onClose, onChange, onMatchChange, onReset,
    } = props;

    const [search, setSearch] = useState("");
    const debouncedSearch = useDebounce(search.trim(), 300);

    const { data, isFetching, error } = useQuery({
        ...mediaFilterSearchOptions(source, mediaType, field, debouncedSearch),
        enabled: debouncedSearch.length >= 2,
    });

    const isSearching = search.trim().length >= 2 && (isFetching || search.trim() !== debouncedSearch);
    const results = debouncedSearch.length >= 2 ? [...new Set((data ?? []).map(item => item.name))] : [];
    const atLimit = selected.length >= MAX_MEDIA_FILTER_VALUES;
    const items = debouncedSearch.length >= 2 ? results : selected;

    const handleToggle = (value: string) => {
        const next = toggleFacetValue(selected, value);
        if (next) onChange(next);
    };

    return (
        <div className="flex min-h-0 flex-1 flex-col">
            <PopoverBackHeader label={label} onBack={onBack} onClose={onClose} dotColor={dotColor}/>

            <div className="shrink-0 border-b border-border/50 px-2.5 py-2.5">
                <SearchInput
                    value={search}
                    autoFocus={!isMobile}
                    maxLength={MEDIA_FILTER_NAME_MAX_LENGTH}
                    aria-label={`Search ${label.toLowerCase()}`}
                    onChange={ev => setSearch(ev.target.value)}
                    placeholder={`Search ${label.toLowerCase()}...`}
                    trailing={isSearching ? <Spinner className="size-3.5"/> : undefined}
                />
            </div>

            <div
                role="group"
                aria-label={label}
                className={cn(
                    "scrollbar-thin flex flex-col gap-0.5 overflow-y-auto overscroll-contain p-1.5",
                    isMobile ? "min-h-0 flex-1" : "h-64",
                )}
            >
                {error ?
                    <p className="py-10 text-center text-xs text-destructive">
                        Couldn’t search {label.toLowerCase()}.
                    </p>
                    : items.length === 0 ?
                        <p className="py-10 text-center text-xs text-muted-foreground">
                            {debouncedSearch.length >= 2
                                ? (isSearching ? "Searching..." : `No matching ${label.toLowerCase()}.`)
                                : `Type at least 2 characters to search ${label.toLowerCase()}.`
                            }
                        </p>
                        :
                        items.map(value => {
                            const checked = selected.includes(value);
                            return (
                                <FilterOptionRow
                                    key={value}
                                    checkboxRole
                                    label={value}
                                    checked={checked}
                                    disabled={!checked && atLimit}
                                    onToggle={() => handleToggle(value)}
                                />
                            );
                        })
                }
            </div>

            {atLimit &&
                <p className="shrink-0 px-2.5 pb-1.5 text-[11px] text-muted-foreground">
                    Up to {MAX_MEDIA_FILTER_VALUES} items.
                </p>
            }

            <FacetLogicFooter
                label={label}
                match={match}
                onReset={onReset}
                multiValue={multiValue}
                onMatchChange={onMatchChange}
                hasActive={selected.length > 0}
            />
        </div>
    );
};


type RangeDraftKey = "minRating" | "maxRating" | "minReleaseYear" | "maxReleaseYear";


export const RangeView = ({ showRating, filters, onBack, onClose, onApply }: {
    onBack: () => void;
    onClose: () => void;
    showRating: boolean;
    filters: AdvancedBrowseFilters;
    onApply: (patch: Partial<AdvancedBrowseFilters>) => void;
}) => {
    const id = useId();
    const committedKey = `${filters.minRating ?? ""}|${filters.maxRating ?? ""}|${filters.minReleaseYear ?? ""}|${filters.maxReleaseYear ?? ""}`;
    const formatNum = (val: number | undefined) => (val !== undefined ? String(val) : "");

    const { draft, setDraft } = useSyncedDraft(committedKey, () => ({
        pending: false,
        minRating: formatNum(filters.minRating),
        maxRating: formatNum(filters.maxRating),
        minReleaseYear: formatNum(filters.minReleaseYear),
        maxReleaseYear: formatNum(filters.maxReleaseYear),
    }));

    const nextPatch = {
        minRating: parseOptionalNumber(draft.minRating),
        maxRating: parseOptionalNumber(draft.maxRating),
        minReleaseYear: parseOptionalNumber(draft.minReleaseYear),
        maxReleaseYear: parseOptionalNumber(draft.maxReleaseYear),
    };

    const parsed = mediaRangeFilterSchema.safeParse(nextPatch);
    const errors: Partial<Record<RangeDraftKey, string>> = {};
    if (!parsed.success) {
        for (const issue of parsed.error.issues) {
            const key = issue.path[0] as RangeDraftKey | undefined;
            if (key && !errors[key]) errors[key] = issue.message;
        }
    }

    const draftKey = `${nextPatch.minRating ?? ""}|${nextPatch.maxRating ?? ""}|${nextPatch.minReleaseYear ?? ""}|${nextPatch.maxReleaseYear ?? ""}`;

    const commitDraft = () => {
        if (!draft.pending || !parsed.success) return;
        setDraft(curr => ({ ...curr, pending: false }), draftKey);
        if (draftKey !== committedKey) {
            onApply(nextPatch);
        }
    };

    useDebounceCallback(draft.pending ? draftKey : null, 400, commitDraft);

    const update = (patch: Partial<Record<RangeDraftKey, string>>) => {
        setDraft(curr => ({ ...curr, ...patch, pending: true }));
    };

    const hasAny = draft.minRating.trim() !== ""
        || draft.maxRating.trim() !== ""
        || draft.minReleaseYear.trim() !== ""
        || draft.maxReleaseYear.trim() !== "";

    const sections: {
        title: string;
        inputMode: "decimal" | "numeric";
        min: { key: RangeDraftKey; label: string };
        max: { key: RangeDraftKey; label: string };
    }[] = [
        ...(showRating ? [{
            title: `Rating (${MEDIA_RATING_MIN}–${MEDIA_RATING_MAX})`,
            inputMode: "decimal" as const,
            min: { key: "minRating" as const, label: "Min" },
            max: { key: "maxRating" as const, label: "Max" },
        }] : []),
        {
            title: "Release year",
            inputMode: "numeric" as const,
            min: { key: "minReleaseYear" as const, label: "From" },
            max: { key: "maxReleaseYear" as const, label: "To" },
        },
    ];

    return (
        <div className="flex flex-col">
            <PopoverBackHeader
                label={showRating ? "Rating & release year" : "Release year"}
                onBack={() => { commitDraft(); onBack(); }}
                onClose={() => { commitDraft(); onClose(); }}
            />
            <div className="flex flex-col gap-3.5 p-3">
                {sections.map(section =>
                    <div key={section.title} className="flex flex-col gap-1.5">
                        <span className="text-xs font-medium text-foreground">{section.title}</span>
                        <div className="grid grid-cols-2 gap-2">
                            {[section.min, section.max].map(field =>
                                <Field key={field.key} data-invalid={!!errors[field.key]}>
                                    <FieldLabel htmlFor={`${id}-${field.key}`} className="text-[11px] text-muted-foreground">
                                        {field.label}
                                    </FieldLabel>
                                    <Input
                                        type="text"
                                        placeholder="Any"
                                        onBlur={commitDraft}
                                        id={`${id}-${field.key}`}
                                        value={draft[field.key]}
                                        inputMode={section.inputMode}
                                        aria-invalid={!!errors[field.key]}
                                        onChange={ev => update({ [field.key]: ev.target.value })}
                                        onKeyDown={ev => (ev.key === "Enter" || ev.key === "Escape") && commitDraft()}
                                    />
                                    <FieldError>{errors[field.key]}</FieldError>
                                </Field>
                            )}
                        </div>
                    </div>
                )}
            </div>

            <PopoverResetFooter
                hasActive={hasAny}
                onReset={() => {
                    setDraft({ pending: false, minRating: "", maxRating: "", minReleaseYear: "", maxReleaseYear: "" }, "|||");
                    onApply({ minRating: undefined, maxRating: undefined, minReleaseYear: undefined, maxReleaseYear: undefined });
                }}
            />
        </div>
    );
};


export const ActivityView = ({ value, availableYears = [], errorBanner, onBack, onClose, onApply }: {
    onBack: () => void;
    onClose: () => void;
    errorBanner?: ReactNode;
    value?: MediaActivityFilter;
    availableYears?: readonly number[];
    onApply: (activity: MediaActivityFilter | undefined) => void;
}) => {
    const id = useId();
    const {
        years, draft, startMonthError, endMonthError, customActive, selectYear, toggleCustomRange, updateMonths, reset,
    } = useActivityFilterState({ value, availableYears, onChange: onApply });

    return (
        <div className="flex flex-col">
            <PopoverBackHeader onBack={onBack} label="Activity" onClose={onClose}/>
            {errorBanner}

            <div className="scrollbar-thin flex max-h-48 flex-col gap-0.5 overflow-y-auto p-1.5">
                <FilterOptionRow
                    label="Any time"
                    onToggle={() => selectYear(undefined)}
                    checked={!customActive && value?.year === undefined}
                />
                {years.map(year => {
                    const selected = !customActive && value?.year === year;
                    return (
                        <FilterOptionRow
                            key={year}
                            checked={selected}
                            labelClassName="tabular-nums"
                            label={`Active in ${year}`}
                            onToggle={() => selectYear(selected ? undefined : year)}
                        />
                    );
                })}
                <FilterOptionRow
                    checked={customActive}
                    label="Custom month range…"
                    onToggle={toggleCustomRange}
                />
            </div>

            {customActive &&
                <div className="flex flex-col gap-2 border-t border-border/50 px-2.5 py-2.5">
                    <ActivityMonthInputs
                        id={id}
                        compact
                        endMonth={draft.endMonth}
                        endError={endMonthError}
                        startMonth={draft.startMonth}
                        startError={startMonthError}
                        onChange={updateMonths}
                    />
                </div>
            }

            <FieldDescription className="border-t border-border/50 px-2.5 py-2 text-[11px]">
                Matches titles with visible recorded monthly activity.
            </FieldDescription>

            <PopoverResetFooter
                onReset={reset}
                hasActive={isActivityFilterActive(value)}
            />
        </div>
    );
};
