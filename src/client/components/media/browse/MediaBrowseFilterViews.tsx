import type * as z from "zod";
import {orpc} from "@/client/rpc/client";
import {skipToken, useQuery} from "@tanstack/react-query";
import {type ReactNode, useId, useState} from "react";
import {getThemeColor} from "@/client/utils/theme";
import type {MediaType, Status} from "@/shared/utils/enums";
import {Input} from "@/client/components/ui/input";
import {Spinner} from "@/client/components/ui/spinner";
import {useSyncedDraft} from "@/client/hooks/use-synced-draft";
import {useDebounce, useDebounceCallback} from "@/client/hooks/use-debounce";
import {SearchInput} from "@/client/components/general/SearchInput";
import {isActivityFilterActive, normalizeActivityFilter} from "@/shared/utils/media/activity";
import {Field, FieldDescription, FieldError, FieldLabel} from "@/client/components/ui/field";
import {ToggleGroup, ToggleGroupItem} from "@/client/components/ui/toggle-group";
import type {MediaFilterSearchSource} from "@/shared/types/media-list.types";
import type {MediaMetadataFilterKey} from "@/shared/media-definitions/definition.registry";
import {searchMediaFilterOptions} from "@/client/components/media/browse/filter-search";
import {getAvailableMediaStatuses, PERSONAL_FLAG_FILTERS, ROLLING_DATE_FILTERS} from "@/client/components/media/browse/media-browse.config";
import {
    DYNAMIC_LIST_MAX_RELATIVE_MONTHS,
    DYNAMIC_LIST_MIN_RELATIVE_MONTHS,
    MAX_MEDIA_FILTER_VALUES,
    MEDIA_FILTER_NAME_MAX_LENGTH,
    MEDIA_RATING_MAX,
    MEDIA_RATING_MIN,
} from "@/shared/utils/constants";
import {
    mediaBrowseFiltersBaseSchema,
    type MediaActivityFilter,
    type MediaBrowseFilters,
    type MediaFilterMatch,
} from "@/shared/schemas/media-filters.schema";
import {CLEARED_PERSONAL_FLAG_FILTERS} from "@/client/components/media/browse/media-filter.utils";
import {
    FilterOptionRow,
    FilterPanelHeader,
    PopoverResetFooter,
} from "@/client/components/media/browse/FilterPrimitives";


const SEGMENT_BRAND_CLASS = "h-6 px-2 text-[11px] text-muted-foreground aria-pressed:border-brand/45 aria-pressed:bg-brand/12 " +
    "aria-pressed:text-brand max-sm:h-10 max-sm:group-data-[spacing=0]/toggle-group:px-3 max-sm:text-sm";

const SEGMENT_NEUTRAL_CLASS = "h-6 px-2 text-[11px] text-muted-foreground aria-pressed:border-border aria-pressed:bg-muted " +
    "aria-pressed:text-foreground max-sm:h-10 max-sm:group-data-[spacing=0]/toggle-group:px-3 max-sm:text-sm";

const SEGMENT_DESTRUCTIVE_CLASS = "h-6 px-2 text-[11px] text-muted-foreground aria-pressed:border-destructive/45 " +
    "aria-pressed:bg-destructive/12 aria-pressed:text-destructive max-sm:h-10 max-sm:group-data-[spacing=0]/toggle-group:px-3 max-sm:text-sm";


const parseOptionalNumber = (raw: string) => {
    if (raw.trim() === "") return undefined;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : Number.NaN;
};


const useDebouncedFilterFields = <TKey extends string, TValue>({
    keys, schema, values, format, parse, onApply,
}: {
    keys: readonly TKey[];
    schema: z.ZodType;
    values: Partial<Record<TKey, TValue>>;
    format: (value: TValue | undefined) => string;
    parse: (raw: string) => TValue | undefined;
    onApply: (patch: Partial<Record<TKey, TValue>>) => void;
}) => {
    const buildKey = (record: Partial<Record<TKey, TValue>>) => `|${keys.map(key => format(record[key])).join("|")}`;
    const committedKey = buildKey(values);

    const { draft, setDraft } = useSyncedDraft(committedKey, () => ({
        pending: false,
        ...Object.fromEntries(keys.map(key => [key, format(values[key])])),
    }) as { pending: boolean } & Record<TKey, string>);

    const nextPatch = Object.fromEntries(keys.map(key => [key, parse(draft[key])])) as Partial<Record<TKey, TValue>>;
    const parsed = schema.safeParse(nextPatch);
    const errors: Partial<Record<TKey, string>> = {};
    if (!parsed.success) {
        for (const issue of parsed.error.issues) {
            const key = issue.path[0] as TKey | undefined;
            if (key && !errors[key]) errors[key] = issue.message;
        }
    }

    const draftKey = buildKey(nextPatch);

    const commit = () => {
        if (!draft.pending || !parsed.success) return;
        setDraft(curr => ({ ...curr, pending: false }), draftKey);
        if (draftKey !== committedKey) onApply(nextPatch);
    };

    useDebounceCallback(draft.pending ? draftKey : null, 400, commit);

    const update = (key: TKey, raw: string) => {
        setDraft(curr => ({ ...curr, [key]: raw, pending: true }));
    };

    const reset = () => {
        setDraft({ pending: false, ...Object.fromEntries(keys.map(key => [key, ""])) } as typeof draft, buildKey({}));
        onApply(Object.fromEntries(keys.map(key => [key, undefined])) as Partial<Record<TKey, TValue>>);
    };

    return {
        draft,
        errors,
        commit,
        update,
        reset,
        hasAny: keys.some(key => draft[key].trim() !== ""),
    };
};


interface FacetViewBaseProps {
    label: string;
    dotColor?: string;
    isMobile: boolean;
    selected: string[];
    onBack: () => void;
    onClose?: () => void;
    multiValue: boolean;
    onReset: () => void;
    match: MediaFilterMatch;
    onChange: (selected: string[]) => void;
    onMatchChange?: (match: MediaFilterMatch) => void;
}


interface FacetViewShellProps extends FacetViewBaseProps {
    search: string;
    items: string[];
    error?: string;
    maxLength?: number;
    emptyMessage: string;
    searchTrailing?: ReactNode;
    onSearchChange: (value: string) => void;
    renderLabel?: (value: string) => string;
}


const FacetViewShell = (props: FacetViewShellProps) => {
    const {
        label, dotColor, isMobile, selected, multiValue, match, search, items, error,
        maxLength, emptyMessage, searchTrailing, renderLabel, onBack, onClose,
        onSearchChange, onChange, onMatchChange, onReset,
    } = props;

    const atLimit = selected.length >= MAX_MEDIA_FILTER_VALUES;

    const handleToggle = (value: string) => {
        if (selected.includes(value)) {
            onChange(selected.filter(item => item !== value));
        }
        else if (!atLimit) {
            onChange([...selected, value]);
        }
    };

    return (
        <div className="flex min-h-0 flex-1 flex-col">
            <FilterPanelHeader label={label} onBack={onBack} onClose={onClose} dotColor={dotColor}/>

            <div className="shrink-0 border-b border-border/50 px-2.5 py-2.5 max-sm:px-3.5 max-sm:py-3">
                <SearchInput
                    value={search}
                    autoFocus={!isMobile}
                    maxLength={maxLength}
                    className="max-sm:h-11"
                    trailing={searchTrailing}
                    aria-label={`Search ${label.toLowerCase()}`}
                    onChange={ev => onSearchChange(ev.target.value)}
                    placeholder={`Search ${label.toLowerCase()}...`}
                />
            </div>

            <div
                role="group"
                aria-label={label}
                className="scrollbar-thin flex flex-col gap-0.5 overflow-y-auto overscroll-contain p-1.5 max-sm:min-h-0 max-sm:flex-1 max-sm:gap-1 max-sm:p-3 sm:h-64"
            >
                {error ?
                    <p className="py-10 text-center text-xs text-destructive max-sm:px-4 max-sm:py-16 max-sm:text-sm">
                        {error}
                    </p>
                    : items.length === 0 ?
                        <p className="py-10 text-center text-xs text-muted-foreground max-sm:px-4 max-sm:py-16 max-sm:text-sm">
                            {emptyMessage}
                        </p>
                        :
                        items.map(value => {
                            const checked = selected.includes(value);
                            return (
                                <FilterOptionRow
                                    key={value}
                                    checkboxRole
                                    checked={checked}
                                    disabled={!checked && atLimit}
                                    onToggle={() => handleToggle(value)}
                                    label={renderLabel ? renderLabel(value) : value}
                                />
                            );
                        })
                }
            </div>

            {atLimit &&
                <p className="shrink-0 px-2.5 pb-1.5 text-[11px] text-muted-foreground max-sm:px-4 max-sm:pb-2.5 max-sm:text-xs">
                    Up to {MAX_MEDIA_FILTER_VALUES} items.
                </p>
            }

            <PopoverResetFooter
                onReset={onReset}
                hasActive={selected.length > 0}
                leading={multiValue && onMatchChange ?
                    <div className="flex items-center gap-2">
                        <span className="text-[11px] text-muted-foreground max-sm:text-sm">Match</span>
                        <ToggleGroup
                            size="sm"
                            spacing={0}
                            value={[match]}
                            variant="outline"
                            disabled={selected.length === 0}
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
        </div>
    );
};


interface StaticFacetViewProps extends FacetViewBaseProps {
    options: readonly string[];
    renderLabel?: (value: string) => string;
}


export const StaticFacetView = ({ options, renderLabel, ...rest }: StaticFacetViewProps) => {
    const [search, setSearch] = useState("");
    const formatName = (val: string) => renderLabel ? renderLabel(val) : val;

    const allNames = [...new Set([...options, ...rest.selected])]
        .sort((a, b) => formatName(a).localeCompare(formatName(b)));
    const visible = searchMediaFilterOptions(allNames, search, renderLabel);

    return (
        <FacetViewShell
            {...rest}
            items={visible}
            search={search}
            renderLabel={renderLabel}
            onSearchChange={setSearch}
            emptyMessage={search ? `No matching ${rest.label.toLowerCase()}.` : `No ${rest.label.toLowerCase()} available.`}
        />
    );
};


interface SearchFacetViewProps extends FacetViewBaseProps {
    mediaType: MediaType;
    field: MediaMetadataFilterKey;
    source: MediaFilterSearchSource;
}


export const SearchFacetView = ({ mediaType, field, source, ...rest }: SearchFacetViewProps) => {
    const [search, setSearch] = useState("");
    const debouncedSearch = useDebounce(search.trim(), 300);

    const searchEnabled = debouncedSearch.length >= 2;
    const { data, isFetching, error } = useQuery(source.type === "tracking"
        ? orpc.lists.searchFilters.queryOptions({
            input: searchEnabled ? { mediaType, field, query: debouncedSearch, username: source.username } : skipToken,
        })
        : orpc.lists.searchScopedFilters.queryOptions({
            input: searchEnabled ? { mediaType, field, query: debouncedSearch, source } : skipToken,
        }));

    const isSearching = search.trim().length >= 2 && (isFetching || search.trim() !== debouncedSearch);
    const results = debouncedSearch.length >= 2 ? [...new Set(data ?? [])] : [];
    const items = debouncedSearch.length >= 2 ? results : rest.selected;
    const lowerLabel = rest.label.toLowerCase();

    return (
        <FacetViewShell
            {...rest}
            items={items}
            search={search}
            onSearchChange={setSearch}
            maxLength={MEDIA_FILTER_NAME_MAX_LENGTH}
            error={error ? `Couldn’t search ${lowerLabel}.` : undefined}
            searchTrailing={isSearching ? <Spinner className="size-3.5 max-sm:size-4"/> : undefined}
            emptyMessage={debouncedSearch.length >= 2
                ? (isSearching ? "Searching..." : `No matching ${lowerLabel}.`)
                : `Type at least 2 characters to search ${lowerLabel}.`
            }
        />
    );
};


const RANGE_KEYS = ["minRating", "maxRating", "minReleaseYear", "maxReleaseYear"] as const;
type RangeDraftKey = (typeof RANGE_KEYS)[number];


export const RangeView = ({ showRating, filters, onBack, onClose, onApply }: {
    onBack: () => void;
    onClose?: () => void;
    showRating: boolean;
    filters: Pick<MediaBrowseFilters, RangeDraftKey>;
    onApply: (patch: Partial<Pick<MediaBrowseFilters, RangeDraftKey>>) => void;
}) => {
    const id = useId();
    const { draft, errors, commit, update, reset, hasAny } = useDebouncedFilterFields({
        keys: RANGE_KEYS,
        values: filters,
        onApply,
        parse: parseOptionalNumber,
        schema: mediaBrowseFiltersBaseSchema,
        format: val => (val !== undefined ? String(val) : ""),
    });

    const sections: {
        title: string;
        inputMode: "decimal" | "numeric";
        fields: { key: RangeDraftKey; label: string }[];
    }[] = [
        ...(showRating ? [{
            title: `Rating (${MEDIA_RATING_MIN}–${MEDIA_RATING_MAX})`,
            inputMode: "decimal" as const,
            fields: [{ key: "minRating" as const, label: "Min" }, { key: "maxRating" as const, label: "Max" }],
        }] : []),
        {
            title: "Release year",
            inputMode: "numeric" as const,
            fields: [{ key: "minReleaseYear" as const, label: "From" }, { key: "maxReleaseYear" as const, label: "To" }],
        },
    ];

    return (
        <div className="flex min-h-0 flex-1 flex-col">
            <FilterPanelHeader
                label={showRating ? "Rating & release year" : "Release year"}
                onBack={() => { commit(); onBack(); }}
                onClose={onClose ? () => { commit(); onClose(); } : undefined}
            />
            <div className="scrollbar-thin flex flex-col gap-3.5 overflow-y-auto p-3 max-sm:min-h-0 max-sm:flex-1 max-sm:gap-6 max-sm:p-4">
                {sections.map(section =>
                    <div key={section.title} className="flex flex-col gap-1.5 max-sm:gap-2.5">
                        <span className="text-xs font-medium text-foreground max-sm:text-base">{section.title}</span>
                        <div className="grid grid-cols-2 gap-2 max-sm:gap-3">
                            {section.fields.map(field =>
                                <Field key={field.key} data-invalid={!!errors[field.key]}>
                                    <FieldLabel htmlFor={`${id}-${field.key}`} className="text-[11px] text-muted-foreground max-sm:text-sm">
                                        {field.label}
                                    </FieldLabel>
                                    <Input
                                        type="text"
                                        placeholder="Any"
                                        onBlur={commit}
                                        id={`${id}-${field.key}`}
                                        value={draft[field.key]}
                                        className="max-sm:h-11"
                                        inputMode={section.inputMode}
                                        aria-invalid={!!errors[field.key]}
                                        onChange={ev => update(field.key, ev.target.value)}
                                        onKeyDown={ev => (ev.key === "Enter" || ev.key === "Escape") && commit()}
                                    />
                                    <FieldError>{errors[field.key]}</FieldError>
                                </Field>
                            )}
                        </div>
                    </div>
                )}
            </div>

            <PopoverResetFooter hasActive={hasAny} onReset={reset}/>
        </div>
    );
};


export const ActivityView = ({ value, availableYears = [], errorBanner, onBack, onClose, onApply }: {
    onBack: () => void;
    onClose?: () => void;
    errorBanner?: ReactNode;
    value?: MediaActivityFilter;
    availableYears?: readonly number[];
    onApply: (activity: MediaActivityFilter | undefined) => void;
}) => {
    const id = useId();
    const hasMonthRange = Boolean(value?.startMonth || value?.endMonth);
    const committedKey = `${value?.year ?? ""}|${value?.startMonth ?? ""}|${value?.endMonth ?? ""}`;

    const { draft, setDraft } = useSyncedDraft(committedKey, () => ({
        showCustom: hasMonthRange,
        endMonth: value?.endMonth ?? "",
        startMonth: value?.startMonth ?? "",
    }));

    const years = [...new Set([
        ...(value?.year !== undefined ? [value.year] : []),
        ...availableYears,
        ...(availableYears.length === 0 ? [new Date().getFullYear()] : []),
    ])].sort((a, b) => b - a);

    const customActive = draft.showCustom || hasMonthRange;
    const parsed = customActive && (draft.startMonth || draft.endMonth)
        ? mediaBrowseFiltersBaseSchema.shape.activity.safeParse({
            ...(draft.startMonth && { startMonth: draft.startMonth }),
            ...(draft.endMonth && { endMonth: draft.endMonth }),
        })
        : null;

    const startMonthError = parsed && !parsed.success ? parsed.error.issues.find(i => i.path[0] === "startMonth")?.message : undefined;
    const endMonthError = parsed && !parsed.success ? parsed.error.issues.find(i => i.path[0] === "endMonth")?.message : undefined;

    const selectYear = (year: number | undefined) => {
        setDraft({ showCustom: false, startMonth: "", endMonth: "" }, `${year ?? ""}||`);
        onApply(year !== undefined ? { year } : undefined);
    };

    const updateMonths = (startMonth: string, endMonth: string) => {
        const next = normalizeActivityFilter({
            ...(startMonth && { startMonth }),
            ...(endMonth && { endMonth }),
        });

        if (!next) {
            setDraft({ showCustom: true, startMonth, endMonth }, "||");
            onApply(undefined);
            return;
        }

        const validated = mediaBrowseFiltersBaseSchema.shape.activity.safeParse(next);
        if (validated.success) {
            setDraft({ showCustom: true, startMonth, endMonth }, `|${validated.data?.startMonth ?? ""}|${validated.data?.endMonth ?? ""}`);
            onApply(validated.data);
            return;
        }

        setDraft({ showCustom: true, startMonth, endMonth });
    };

    const toggleCustomRange = () => {
        if (customActive) {
            selectYear(undefined);
            return;
        }
        setDraft({ showCustom: true, startMonth: "", endMonth: "" }, "||");
        if (value?.year !== undefined) onApply(undefined);
    };

    return (
        <div className="flex min-h-0 flex-1 flex-col">
            <FilterPanelHeader onBack={onBack} label="Activity" onClose={onClose}/>

            <div className="scrollbar-thin flex flex-col max-sm:min-h-0 max-sm:flex-1 max-sm:overflow-y-auto">
                {errorBanner}

                <div className="scrollbar-thin flex flex-col gap-0.5 p-1.5 max-sm:gap-1 max-sm:p-3 sm:max-h-80 sm:overflow-y-auto">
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
                    <div className="grid grid-cols-2 gap-2 border-t border-border/50 px-2.5 py-2.5 max-sm:grid-cols-1 max-sm:gap-3 max-sm:px-4 max-sm:py-3.5">
                        {[
                            { key: "start", label: "From", value: draft.startMonth, error: startMonthError, onChange: (val: string) => updateMonths(val, draft.endMonth) },
                            { key: "end", label: "To", value: draft.endMonth, error: endMonthError, onChange: (val: string) => updateMonths(draft.startMonth, val) },
                        ].map(field =>
                            <Field key={field.key} data-invalid={!!field.error}>
                                <FieldLabel htmlFor={`${id}-${field.key}`} className="text-[11px] text-muted-foreground max-sm:text-sm">
                                    {field.label}
                                </FieldLabel>
                                <Input
                                    type="month"
                                    value={field.value}
                                    id={`${id}-${field.key}`}
                                    aria-invalid={!!field.error}
                                    onChange={ev => field.onChange(ev.target.value)}
                                    className="h-8 text-xs max-sm:h-11 max-sm:text-base"
                                />
                                {field.error && <FieldError>{field.error}</FieldError>}
                            </Field>
                        )}
                    </div>
                }

                <FieldDescription className="border-t border-border/50 px-2.5 py-2 text-[11px] max-sm:px-4 max-sm:py-3 max-sm:text-xs">
                    Matches titles with visible recorded monthly activity.
                </FieldDescription>
            </div>

            <PopoverResetFooter
                onReset={() => selectYear(undefined)}
                hasActive={isActivityFilterActive(value)}
            />
        </div>
    );
};


export const StatusView = ({ mediaTypes, selected, onBack, onClose, onChange }: {
    onBack: () => void;
    onClose?: () => void;
    selected: Status[] | undefined;
    mediaTypes: readonly MediaType[];
    onChange: (statuses: Status[] | undefined) => void;
}) => {
    const active = selected ?? [];
    const items = [...new Set([...getAvailableMediaStatuses(mediaTypes), ...active])];

    const toggle = (status: Status) => {
        const next = active.includes(status)
            ? active.filter(value => value !== status)
            : [...active, status];
        onChange(next.length ? next : undefined);
    };

    return (
        <div className="flex min-h-0 flex-1 flex-col">
            <FilterPanelHeader label="Status" onBack={onBack} onClose={onClose}/>
            <div className="scrollbar-thin flex flex-col gap-0.5 overflow-y-auto p-1.5 max-sm:min-h-0 max-sm:flex-1 max-sm:gap-1 max-sm:p-3 sm:max-h-80">
                {items.map(status =>
                    <FilterOptionRow
                        key={status}
                        checkboxRole
                        label={status}
                        dotColor={getThemeColor(status)}
                        onToggle={() => toggle(status)}
                        checked={active.includes(status)}
                    />
                )}
            </div>
            <PopoverResetFooter
                hasActive={selected !== undefined}
                onReset={() => onChange(undefined)}
            />
        </div>
    );
};


type FlagFilterKey = (typeof PERSONAL_FLAG_FILTERS)[number]["key"];
type FlagFilters = Pick<MediaBrowseFilters, FlagFilterKey> & { hideCommon?: boolean };


export const FlagsView = ({ filters, allowHideCommon, onBack, onClose, onApply }: {
    onBack: () => void;
    onClose?: () => void;
    allowHideCommon: boolean;
    filters: FlagFilters;
    onApply: (patch: Partial<FlagFilters>) => void;
}) => {
    const hasFlags = PERSONAL_FLAG_FILTERS.some(row => filters[row.key] !== undefined)
        || (allowHideCommon && Boolean(filters.hideCommon));

    return (
        <div className="flex min-h-0 flex-1 flex-col">
            <FilterPanelHeader label="Flags" onBack={onBack} onClose={onClose}/>
            <div className="scrollbar-thin flex flex-col divide-y divide-border/50 overflow-y-auto p-2 max-sm:min-h-0 max-sm:flex-1 max-sm:p-3">
                {PERSONAL_FLAG_FILTERS.map(row => {
                    const value = filters[row.key] === undefined ? "any" : String(filters[row.key]);
                    return (
                        <div
                            key={row.key}
                            className="flex items-center justify-between gap-2 py-2 first:pt-1 last:pb-1 max-sm:flex-col max-sm:items-stretch max-sm:py-3"
                        >
                            <span className="text-xs font-medium text-foreground max-sm:text-sm">
                                {row.field}
                            </span>
                            <ToggleGroup
                                size="sm"
                                spacing={0}
                                value={[value]}
                                variant="outline"
                                aria-label={row.field}
                                className="grid w-52 shrink-0 grid-cols-3 max-sm:w-full"
                                onValueChange={vals => {
                                    const next = vals[0];
                                    if (!next) return;
                                    onApply({ [row.key]: next === "any" ? undefined : next === "true" });
                                }}
                            >
                                <ToggleGroupItem value="any" className={`${SEGMENT_NEUTRAL_CLASS} min-w-0 group-data-[spacing=0]/toggle-group:px-1.5`}>
                                    Any
                                </ToggleGroupItem>
                                <ToggleGroupItem value="true" className={`${SEGMENT_BRAND_CLASS} min-w-0 group-data-[spacing=0]/toggle-group:px-1.5`}>
                                    {row.yes}
                                </ToggleGroupItem>
                                <ToggleGroupItem value="false" className={`${SEGMENT_DESTRUCTIVE_CLASS} min-w-0 group-data-[spacing=0]/toggle-group:px-1.5`}>
                                    {row.no}
                                </ToggleGroupItem>
                            </ToggleGroup>
                        </div>
                    );
                })}

                {allowHideCommon &&
                    <div className="pt-2 max-sm:pt-3">
                        <FilterOptionRow
                            checkboxRole
                            className="h-9"
                            label="Hide titles already in my list"
                            checked={Boolean(filters.hideCommon)}
                            onToggle={() => onApply({ hideCommon: filters.hideCommon ? undefined : true })}
                        />
                    </div>
                }
            </div>
            <PopoverResetFooter
                hasActive={hasFlags}
                onReset={() => onApply({
                    ...CLEARED_PERSONAL_FLAG_FILTERS,
                    ...(allowHideCommon && { hideCommon: undefined }),
                })}
            />
        </div>
    );
};


const ROLLING_DATE_KEYS = ROLLING_DATE_FILTERS.map(row => row.key);
type RollingDateKey = (typeof ROLLING_DATE_FILTERS)[number]["key"];


export const RollingDatesView = ({ filters, onBack, onClose, onApply }: {
    onBack: () => void;
    onClose?: () => void;
    filters: Pick<MediaBrowseFilters, RollingDateKey>;
    onApply: (patch: Partial<Pick<MediaBrowseFilters, RollingDateKey>>) => void;
}) => {
    const id = useId();
    const { draft, errors, commit, update, reset, hasAny } = useDebouncedFilterFields({
        keys: ROLLING_DATE_KEYS,
        values: filters,
        onApply,
        schema: mediaBrowseFiltersBaseSchema,
        format: val => (val !== undefined ? String(val.monthsAgo) : ""),
        parse: raw => {
            const parsed = parseOptionalNumber(raw);
            return parsed === undefined ? undefined : { monthsAgo: parsed };
        },
    });

    return (
        <div className="flex min-h-0 flex-1 flex-col">
            <FilterPanelHeader
                label="Rolling dates"
                onBack={() => { commit(); onBack(); }}
                onClose={onClose ? () => { commit(); onClose(); } : undefined}
            />
            <div className="scrollbar-thin flex flex-col gap-3 overflow-y-auto p-3 max-sm:min-h-0 max-sm:flex-1 max-sm:gap-5 max-sm:p-4">
                {ROLLING_DATE_FILTERS.map(({ key, label, placeholder }) =>
                    <Field key={key} data-invalid={!!errors[key]}>
                        <FieldLabel htmlFor={`${id}-${key}`} className="text-[11px] text-muted-foreground max-sm:text-sm">
                            {label}
                        </FieldLabel>
                        <Input
                            type="text"
                            onBlur={commit}
                            inputMode="numeric"
                            id={`${id}-${key}`}
                            value={draft[key]}
                            className="max-sm:h-11"
                            placeholder={placeholder}
                            aria-invalid={!!errors[key]}
                            onChange={ev => update(key, ev.target.value)}
                            onKeyDown={ev => (ev.key === "Enter" || ev.key === "Escape") && commit()}
                            aria-description={`Enter between ${DYNAMIC_LIST_MIN_RELATIVE_MONTHS} and ${DYNAMIC_LIST_MAX_RELATIVE_MONTHS} months`}
                        />
                        <FieldError>{errors[key]}</FieldError>
                    </Field>
                )}
                <FieldDescription className="text-[11px] max-sm:text-xs">
                    These periods move with the calendar, so a six-month rule stays six months old.
                </FieldDescription>
            </div>
            <PopoverResetFooter hasActive={hasAny} onReset={reset}/>
        </div>
    );
};
