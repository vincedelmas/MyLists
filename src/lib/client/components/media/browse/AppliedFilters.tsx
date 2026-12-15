import {X} from "lucide-react";
import type {MediaType} from "@/lib/utils/enums";
import {getThemeColor} from "@/lib/client/theme";
import {capitalize} from "@/lib/utils/formatting/text";
import {Button} from "@/lib/client/components/ui/button";
import {formatNumber} from "@/lib/utils/formatting/number";
import {isActivityFilterActive} from "@/lib/utils/media/activity";
import type {MediaBrowseFilters} from "@/lib/schemas/media-browse.schema";
import {PERSONAL_FLAG_FILTERS} from "@/lib/client/components/media/browse/media-browse.config";
import {
    formatActivityFilterLabel,
    formatRangeBand,
    getMediaFilterGroups,
    type MediaBrowseFilterKey,
    type MediaBrowseFilterScope,
} from "@/lib/client/components/media/browse/media-filter.utils";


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
    dotColor?: string;
    operator?: string;
    valueTitle?: string;
    removeLabel: string;
    onRemove: () => void;
}


const formatPillValues = (labels: string[]) => {
    if (labels.length <= 2) return labels.join(", ");
    return `${labels.slice(0, 2).join(", ")} +${labels.length - 2}`;
};


const CompoundPill = ({ pill }: { pill: CompoundFilterPill }) => (
    <div className="inline-flex h-7 max-w-full items-stretch divide-x divide-border/75 overflow-hidden rounded-md border border-border bg-background/80 text-xs max-sm:h-9 max-sm:rounded-lg max-sm:text-sm">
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

        <span title={pill.valueTitle ?? pill.value} className="inline-flex min-w-0 max-w-56 items-center px-2 font-medium text-foreground max-sm:px-2.5">
            <span className="truncate">{pill.value}</span>
        </span>

        <button
            type="button"
            onClick={pill.onRemove}
            aria-label={pill.removeLabel}
            className="inline-flex shrink-0 items-center justify-center px-1.5 text-muted-foreground
            transition-colors hover:bg-accent hover:text-foreground outline-none focus-visible:bg-accent max-sm:px-2.5"
        >
            <X className="size-3 max-sm:size-4" aria-hidden="true"/>
        </button>
    </div>
);


interface BrowseAppliedFiltersProps {
    total: number;
    totalPages: number;
    itemLabel?: string;
    hasCustomSort?: boolean;
    onReset: () => void;
    singleMediaType?: MediaType;
    additionalGroups?: AppliedFilterGroup[];
    filters: MediaBrowseFilters & { hideCommon?: boolean };
    onRemove: (key: MediaBrowseFilterKey, scope?: MediaBrowseFilterScope) => void;
}


export const BrowseAppliedFilters = (props: BrowseAppliedFiltersProps) => {
    const {
        filters, total, totalPages, itemLabel, singleMediaType, hasCustomSort,
        onRemove, onReset, additionalGroups = [],
    } = props;

    const pills: CompoundFilterPill[] = [];

    const trimmedSearch = filters.search?.trim();
    if (trimmedSearch) {
        pills.push({
            key: "search",
            field: "Search",
            value: trimmedSearch,
            onRemove: () => onRemove("search"),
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
            onRemove: () => onRemove("mediaType"),
            removeLabel: `Remove Type: ${label}`,
        });
    }

    if (filters.library) {
        const label = filters.library === "in" ? "In my list" : "Not in my list";
        pills.push({
            key: "library",
            field: "Library",
            value: label,
            onRemove: () => onRemove("library"),
            removeLabel: `Remove Library: ${label}`,
        });
    }

    if (filters.status?.length) {
        pills.push({
            key: "status",
            field: "Status",
            value: formatPillValues(filters.status),
            valueTitle: filters.status.join(", "),
            operator: filters.status.length > 1 ? "is any of" : "is",
            dotColor: filters.status.length === 1 ? getThemeColor(filters.status[0]) : undefined,
            onRemove: () => onRemove("status"),
            removeLabel: `Remove Status: ${filters.status.join(", ")}`,
        });
    }

    const flagLabels = [
        ...PERSONAL_FLAG_FILTERS.filter(flag => filters[flag.key] === true).map(flag => flag.pillLabel),
        ...(filters.hideCommon ? ["Hide in my list"] : []),
    ];
    if (flagLabels.length > 0) {
        pills.push({
            key: "flags",
            field: "Flags",
            value: flagLabels.join(", "),
            valueTitle: flagLabels.join(", "),
            onRemove: () => onRemove("flags"),
            removeLabel: `Remove Flags: ${flagLabels.join(", ")}`,
        });
    }

    const ratingLabel = formatRangeBand(filters.minRating, filters.maxRating, {
        both: (min, max) => `${min}–${max}`,
        min: min => `≥ ${min}`,
        max: max => `≤ ${max}`,
    });
    if (ratingLabel) {
        pills.push({
            key: "ratingRange",
            field: "Rating",
            value: ratingLabel,
            onRemove: () => onRemove("ratingRange"),
            removeLabel: `Remove Rating ${ratingLabel}`,
        });
    }

    const releaseYearLabel = formatRangeBand(filters.minReleaseYear, filters.maxReleaseYear, {
        both: (min, max) => `${min}–${max}`,
        min: min => `≥ ${min}`,
        max: max => `≤ ${max}`,
    });
    if (releaseYearLabel) {
        pills.push({
            key: "releaseYearRange",
            field: "Release year",
            value: releaseYearLabel,
            onRemove: () => onRemove("releaseYearRange"),
            removeLabel: `Remove Release year ${releaseYearLabel}`,
        });
    }

    if (isActivityFilterActive(filters.activity)) {
        const label = formatActivityFilterLabel(filters.activity);
        pills.push({
            key: "activity",
            field: "Activity",
            value: label,
            onRemove: () => onRemove("activity"),
            removeLabel: `Remove Activity: ${label}`,
        });
    }

    for (const group of getMediaFilterGroups(filters.mediaFilters, { singleMediaType })) {
        if (group.field === "excludeTags") continue;

        const field = group.field;
        const labels = group.items.map(item => item.label);

        pills.push({
            key: `${group.mediaType}.${field}`,
            field: group.fieldLabel,
            value: formatPillValues(labels),
            valueTitle: labels.join(", "),
            dotColor: singleMediaType === group.mediaType ? undefined : getThemeColor(group.mediaType),
            operator: group.items.length > 1 ? (group.matchAll ? "is all of" : "is any of") : "is",
            onRemove: () => onRemove("mediaFilters", { mediaType: group.mediaType, field }),
            removeLabel: `Remove ${group.label}: ${labels.join(", ")}`,
        });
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
