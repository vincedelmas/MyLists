import {X} from "lucide-react";
import {cn} from "@/client/utils/classnames";
import type {MediaType} from "@/shared/utils/enums";
import {getThemeColor} from "@/client/utils/theme";
import {capitalize} from "@/shared/utils/formatting/text";
import {Button} from "@/client/components/ui/button";
import {formatNumber} from "@/shared/utils/formatting/number";
import {formatMonthYear} from "@/shared/utils/formatting/date";
import {isActivityFilterActive} from "@/shared/utils/media/activity";
import {MEDIA_RATING_MAX} from "@/shared/utils/constants";
import type {MediaMetadataFilterKey} from "@/shared/media-definitions/definition.registry";
import type {FilterMenuView} from "@/client/components/media/browse/MediaBrowseFilterMenu";
import type {MediaActivityFilter, MediaBrowseFilters, ScopedMediaFilterValues} from "@/shared/schemas/media-filters.schema";
import {PERSONAL_FLAG_FILTERS, ROLLING_DATE_FILTERS} from "@/client/components/media/browse/media-browse.config";
import {
    CLEARED_PERSONAL_FLAG_FILTERS,
    getMediaFilterDefinitions,
    mergeScopedMediaFilter,
    type BrowseFilterPatch,
} from "@/client/components/media/browse/media-filter.utils";


interface AppliedFilterGroup {
    key: string;
    label: string;
    items: {
        key: string;
        label: string;
        removeLabel: string;
        onRemove: () => void;
    }[];
}


interface CompoundFilterPill {
    key: string;
    field: string;
    value: string;
    active?: boolean;
    dotColor?: string;
    operator?: string;
    valueTitle?: string;
    removeLabel: string;
    onEdit?: () => void;
    onRemove: () => void;
}


const formatPillValues = (labels: string[]) => {
    if (labels.length <= 2) return labels.join(", ");
    return `${labels.slice(0, 2).join(", ")} +${labels.length - 2}`;
};


const formatRangeBand = (
    min: number | undefined,
    max: number | undefined,
    suffix = "",
): string | undefined => {
    const hasMin = min !== undefined && Number.isFinite(min);
    const hasMax = max !== undefined && Number.isFinite(max);

    if (hasMin && hasMax) return `${min}–${max}${suffix}`;
    if (hasMin) return `≥ ${min}${suffix}`;
    if (hasMax) return `≤ ${max}${suffix}`;

    return undefined;
};


const formatActivityFilterLabel = (activity: MediaActivityFilter): string => {
    if (activity.year !== undefined) return `Active in ${activity.year}`;

    const startLabel = activity.startMonth ? formatMonthYear(activity.startMonth, { month: "short" }) : undefined;
    const endLabel = activity.endMonth ? formatMonthYear(activity.endMonth, { month: "short" }) : undefined;

    if (startLabel && endLabel) {
        return startLabel === endLabel ? `Active in ${startLabel}` : `Active ${startLabel}–${endLabel}`;
    }
    if (startLabel) return `Active from ${startLabel}`;
    if (endLabel) return `Active through ${endLabel}`;

    return "Active";
};


export const CompoundPill = ({ pill }: { pill: CompoundFilterPill }) => {
    const body = (
        <>
            <span className="inline-flex shrink-0 items-center gap-1.5 px-2 font-medium text-muted-foreground max-sm:px-2.5">
                {pill.dotColor &&
                    <span
                        aria-hidden="true"
                        className="size-1.5 shrink-0 rounded-full max-sm:size-2"
                        style={{ backgroundColor: pill.dotColor }}
                    />
                }
                {pill.field}
            </span>

            {pill.operator &&
                <span className="inline-flex shrink-0 items-center px-2 font-medium text-muted-foreground max-sm:px-2.5">
                    {pill.operator}
                </span>
            }

            <span
                title={pill.valueTitle ?? pill.value}
                className="inline-flex min-w-0 max-w-56 items-center px-2 font-medium text-foreground max-sm:px-2.5"
            >
                <span className="truncate">{pill.value}</span>
            </span>
        </>
    );

    return (
        <div
            className={cn(
                "inline-flex h-7 max-w-full items-stretch divide-x divide-border/75 overflow-hidden rounded-md border border-border bg-background/80 text-xs transition-colors max-sm:h-9 max-sm:rounded-lg max-sm:text-sm",
                pill.onEdit && "hover:border-brand/50",
                pill.active && "border-brand/60 ring-1 ring-brand/25",
            )}
        >
            {pill.onEdit ?
                <button
                    type="button"
                    onClick={pill.onEdit}
                    aria-label={`Edit ${pill.field}`}
                    className="inline-flex min-w-0 items-stretch divide-x divide-border/75 text-left outline-none transition-colors hover:bg-muted/40 focus-visible:bg-accent disabled:pointer-events-none disabled:opacity-50"
                >
                    {body}
                </button>
                :
                body
            }

            <button
                type="button"
                onClick={pill.onRemove}
                aria-label={pill.removeLabel}
                className="inline-flex shrink-0 items-center justify-center px-1.5 text-muted-foreground
                transition-colors hover:bg-accent hover:text-foreground outline-none focus-visible:bg-accent disabled:pointer-events-none disabled:opacity-50 max-sm:px-2.5"
            >
                <X className="size-3 max-sm:size-4" aria-hidden="true"/>
            </button>
        </div>
    );
};


interface BrowseAppliedFiltersProps {
    total: number;
    totalPages: number;
    itemLabel?: string;
    hasCustomSort?: boolean;
    onReset: () => void;
    singleMediaType?: MediaType;
    additionalGroups?: AppliedFilterGroup[];
    onRemove: (patch: BrowseFilterPatch) => void;
    filters: MediaBrowseFilters & { hideCommon?: boolean };
}


const isSameFilterView = (a: FilterMenuView | undefined, b: FilterMenuView) => {
    if (!a || a.view !== b.view) return false;
    if (a.view === "facet" && b.view === "facet") return a.mediaType === b.mediaType && a.field === b.field;
    return true;
};


export const buildBrowseFilterPills = (options: {
    singleMediaType?: MediaType;
    activeView?: FilterMenuView;
    additionalGroups?: AppliedFilterGroup[];
    onEditView?: (view: FilterMenuView) => void;
    onRemove?: (patch: BrowseFilterPatch) => void;
    filters: MediaBrowseFilters & { hideCommon?: boolean };
}): CompoundFilterPill[] => {
    const { filters, singleMediaType, activeView, onEditView, onRemove, additionalGroups = [] } = options;
    const pills: CompoundFilterPill[] = [];
    const remove = (patch: BrowseFilterPatch) => () => onRemove?.(patch);

    const bindView = (targetView: FilterMenuView) => onEditView ? {
        active: isSameFilterView(activeView, targetView),
        onEdit: () => onEditView(targetView),
    } : {};

    const trimmedSearch = filters.search?.trim();
    if (trimmedSearch) {
        pills.push({
            key: "search",
            field: "Search",
            value: trimmedSearch,
            onRemove: remove({ search: undefined }),
            removeLabel: `Remove Search: ${trimmedSearch}`,
        });
    }

    if (filters.mediaType) {
        const label = capitalize(filters.mediaType);
        pills.push({
            key: "mediaType",
            field: "Type",
            value: label,
            dotColor: getThemeColor(filters.mediaType),
            onRemove: remove({ mediaType: undefined }),
            removeLabel: `Remove Type: ${label}`,
        });
    }

    if (filters.library) {
        const label = filters.library === "in" ? "In my list" : "Not in my list";
        pills.push({
            key: "library",
            field: "Library",
            value: label,
            onRemove: remove({ library: undefined }),
            removeLabel: `Remove Library: ${label}`,
        });
    }

    if (filters.status?.length) {
        const statuses = filters.status;
        pills.push({
            key: "status",
            field: "Status",
            value: formatPillValues(statuses),
            valueTitle: statuses.join(", "),
            operator: statuses.length > 1 ? "is any of" : "is",
            dotColor: statuses.length === 1 ? getThemeColor(statuses[0]) : undefined,
            onRemove: remove({ status: undefined }),
            removeLabel: `Remove Status: ${statuses.join(", ")}`,
            ...bindView({ view: "status" }),
        });
    }

    const flagLabels = [
        ...PERSONAL_FLAG_FILTERS.flatMap(flag => {
            const val = filters[flag.key];
            if (val === true) return [flag.trueLabel];
            if (val === false) return [flag.falseLabel];
            return [];
        }),
        ...(filters.hideCommon ? ["Hide in my list"] : []),
    ];
    if (flagLabels.length > 0) {
        pills.push({
            key: "flags",
            field: "Flags",
            value: flagLabels.join(", "),
            valueTitle: flagLabels.join(", "),
            onRemove: remove({
                ...CLEARED_PERSONAL_FLAG_FILTERS,
                ...(filters.hideCommon !== undefined && { hideCommon: undefined }),
            }),
            removeLabel: `Remove Flags: ${flagLabels.join(", ")}`,
            ...bindView({ view: "flags" }),
        });
    }

    const ratingLabel = formatRangeBand(filters.minRating, filters.maxRating, ` / ${MEDIA_RATING_MAX}`);
    if (ratingLabel) {
        pills.push({
            key: "ratingRange",
            field: "Rating",
            value: ratingLabel,
            onRemove: remove({ minRating: undefined, maxRating: undefined }),
            removeLabel: `Remove Rating ${ratingLabel}`,
            ...bindView({ view: "range" }),
        });
    }

    const releaseYearLabel = formatRangeBand(filters.minReleaseYear, filters.maxReleaseYear);
    if (releaseYearLabel) {
        pills.push({
            key: "releaseYearRange",
            field: "Release year",
            value: releaseYearLabel,
            onRemove: remove({ minReleaseYear: undefined, maxReleaseYear: undefined }),
            removeLabel: `Remove Release year ${releaseYearLabel}`,
            ...bindView({ view: "range" }),
        });
    }

    for (const rolling of ROLLING_DATE_FILTERS) {
        const val = filters[rolling.key];
        if (!val) continue;
        const unit = val.monthsAgo === 1 ? "month" : "months";
        const formatted = `${val.monthsAgo} ${unit}${rolling.suffix}`;
        pills.push({
            key: rolling.key,
            field: rolling.field,
            operator: rolling.operator,
            value: formatted,
            onRemove: remove({ [rolling.key]: undefined }),
            removeLabel: `Remove ${rolling.field} ${rolling.operator} ${formatted}`,
            ...bindView({ view: "rolling" }),
        });
    }

    if (isActivityFilterActive(filters.activity)) {
        const label = formatActivityFilterLabel(filters.activity);
        pills.push({
            key: "activity",
            field: "Activity",
            value: label,
            onRemove: remove({ activity: undefined }),
            removeLabel: `Remove Activity: ${label}`,
            ...bindView({ view: "activity" }),
        });
    }

    for (const [type, rawScoped] of Object.entries(filters.mediaFilters ?? {})) {
        if (!rawScoped) continue;
        const scoped = rawScoped as ScopedMediaFilterValues;
        const mediaType = type as MediaType;
        const hidePrefix = singleMediaType === mediaType;
        const prefix = hidePrefix ? "" : `${capitalize(mediaType)} · `;
        const dotColor = hidePrefix ? undefined : getThemeColor(mediaType);

        const pushScopedPill = (field: "tags" | "genres" | MediaMetadataFilterKey, title: string, labels: string[], matchAll: boolean) => {
            const fieldLabel = `${prefix}${title}`;
            pills.push({
                key: `${mediaType}.${field}`,
                field: fieldLabel,
                dotColor,
                value: formatPillValues(labels),
                valueTitle: labels.join(", "),
                operator: labels.length > 1 ? (matchAll ? "is all of" : "is any of") : "is",
                onRemove: remove({ mediaFilters: mergeScopedMediaFilter(filters.mediaFilters, mediaType, { [field]: undefined }) }),
                removeLabel: `Remove ${fieldLabel}: ${labels.join(", ")}`,
                ...bindView({ view: "facet", mediaType, field }),
            });
        };

        for (const def of [...getMediaFilterDefinitions(mediaType), { key: "genres" as const, title: "Genres", render: undefined }]) {
            const values = scoped[def.key];
            if (!values?.length) continue;
            pushScopedPill(
                def.key,
                def.title,
                values.map(val => (def.render ? def.render(val) : val)),
                scoped.match?.[def.key] === "all",
            );
        }

        if (scoped.tags?.length) {
            pushScopedPill("tags", "Tags", scoped.tags, scoped.tagsMatch === "all");
        }
    }

    for (const group of additionalGroups) {
        for (const item of group.items) {
            pills.push({
                key: `${group.key}-${item.key}`,
                field: group.label,
                value: item.label,
                onRemove: item.onRemove,
                removeLabel: item.removeLabel,
            });
        }
    }

    return pills;
};


export const BrowseAppliedFilters = (props: BrowseAppliedFiltersProps) => {
    const {
        filters, total, totalPages, itemLabel, singleMediaType, hasCustomSort,
        onRemove, onReset, additionalGroups = [],
    } = props;

    const pills = buildBrowseFilterPills({ filters, singleMediaType, onRemove, additionalGroups });

    const hasCustomSorting = hasCustomSort ?? (filters.sorting !== undefined && filters.sorting !== "default");
    const canReset = pills.length > 0 || hasCustomSorting;
    const displayLabel = itemLabel ?? (total === 1 ? "title" : "titles");

    return (
        <div className="flex min-h-7 flex-wrap items-center justify-between gap-x-3 gap-y-2" role="group" aria-label="Browsing results and filters">
            <span className="inline-flex h-7 shrink-0 items-center gap-1 text-xs text-muted-foreground">
                <span className="text-sm font-semibold tabular-nums text-foreground">
                    {formatNumber(total)}
                </span>
                {" "}{displayLabel}
            </span>

            {canReset &&
                <>
                    <span className="h-4 shrink-0 border-l max-sm:hidden" aria-hidden="true"/>
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 max-sm:order-3 max-sm:basis-full max-sm:gap-2">
                        {pills.map(pill => <CompoundPill key={pill.key} pill={pill}/>)}

                        <Button
                            size="xs"
                            type="button"
                            variant="ghost"
                            onClick={onReset}
                            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground max-sm:h-9 max-sm:px-3 max-sm:text-sm"
                        >
                            Clear all
                        </Button>
                    </div>
                </>
            }

            {totalPages > 1 &&
                <span className="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground max-sm:order-2">
                    Page {filters.page ?? 1} / {totalPages}
                </span>
            }
        </div>
    );
};
