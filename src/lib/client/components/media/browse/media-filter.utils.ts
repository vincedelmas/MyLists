import {pick} from "@/lib/utils/arrays-objects";
import {capitalize} from "@/lib/utils/formatting/text";
import {formatMonthYear} from "@/lib/utils/formatting/date";
import {MAX_MEDIA_FILTER_VALUES} from "@/lib/utils/constants";
import {isActivityFilterActive} from "@/lib/utils/media/activity";
import {MediaType, Status} from "@/lib/utils/enums";
import {getMediaConfig} from "@/lib/client/components/media/media-config";
import type {MediaBrowseFilters} from "@/lib/schemas/media-browse.schema";
import {getMediaDefinition, type MediaFilterKeyFor} from "@/lib/media-definitions/definition.registry";
import {getAvailableMediaStatuses} from "@/lib/client/components/media/browse/media-browse.config";
import {
    commonMediaFilters,
    PERSONAL_COMMON_FILTER_KEYS,
    type MediaActivityFilter,
    type MediaFilterMatch,
    type ScopedMediaArrayFilterKey,
    type ScopedMediaFieldKey,
    type ScopedMediaFilters,
    type ScopedMediaFilterValues,
    type ScopedMediaMatchMap,
} from "@/lib/schemas/media-filters.schema";


export type MediaBrowseFilterKey = Exclude<keyof MediaBrowseFilters, "page" | "sorting"> | "flags" | "hideCommon" | "ratingRange" | "releaseYearRange";


export type AdvancedBrowseFilters = Omit<MediaBrowseFilters, "page" | "search" | "mediaType" | "library" | "sorting"> & {
    hideCommon?: boolean;
};


export type MediaBrowseFilterScope = {
    mediaType: MediaType;
    field: ScopedMediaArrayFilterKey;
};


export const EMPTY_ADVANCED_FILTERS: AdvancedBrowseFilters = {
    ...Object.fromEntries(
        Object.keys(commonMediaFilters)
            .filter(key => key !== "search")
            .map(key => [key, undefined]),
    ),
    hideCommon: undefined,
    mediaFilters: undefined,
} as AdvancedBrowseFilters;


const ADVANCED_FILTER_KEYS = Object.keys(EMPTY_ADVANCED_FILTERS) as (keyof AdvancedBrowseFilters)[];


export const pickAdvancedBrowseFilters = (filters: Partial<AdvancedBrowseFilters>): AdvancedBrowseFilters => {
    return pick(filters, ADVANCED_FILTER_KEYS);
};


export const parseOptionalNumber = (raw: string) => {
    if (raw.trim() === "") return undefined;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : Number.NaN;
};


export const getActivityYearOptions = (availableYears: readonly number[] = [], selectedYear?: number) => {
    const currentYear = new Date().getFullYear();

    return [...new Set([
        ...(selectedYear !== undefined ? [selectedYear] : []),
        ...availableYears,
        ...(availableYears.length === 0 ? [currentYear] : []),
    ])].sort((a, b) => b - a);
};


const cleanRecord = <T extends Record<string, unknown>>(record: T | undefined): T | undefined => {
    if (!record) return undefined;

    const entries = Object.entries(record).filter(([, value]) => {
        if (value === undefined) return false;
        if (Array.isArray(value)) return value.length > 0;
        if (typeof value === "object" && value !== null) return Object.keys(value).length > 0;
        return true;
    });

    return entries.length > 0 ? Object.fromEntries(entries) as T : undefined;
};


const cleanScopedEntry = <T extends object>(entry: T): T | undefined => {
    const normalized: Record<string, unknown> = { ...(entry as Record<string, unknown>) };

    if ("match" in normalized) {
        const match = normalized.match as Record<string, MediaFilterMatch | undefined> | undefined;
        normalized.match = match
            ? cleanRecord(Object.fromEntries(
                Object.entries(match).filter(([field, mode]) => {
                    if (!mode || mode === "any") return false;
                    const values = normalized[field];
                    return Array.isArray(values) && values.length > 0;
                }),
            ))
            : undefined;
    }

    if ("tagsMatch" in normalized && (normalized.tagsMatch === "any" || !Array.isArray(normalized.tags) || normalized.tags.length === 0)) {
        normalized.tagsMatch = undefined;
    }

    if ("tagRules" in normalized && Array.isArray(normalized.tagRules)) {
        const cleanedRules = (normalized.tagRules as Record<string, unknown>[])
            .map(rule => {
                const nextRule: Record<string, unknown> = { ...rule };
                if (nextRule.tagsMatch === "any" || !Array.isArray(nextRule.tags) || nextRule.tags.length === 0) {
                    nextRule.tagsMatch = undefined;
                }
                return cleanRecord(nextRule);
            })
            .filter((rule): rule is Record<string, unknown> => rule !== undefined);

        normalized.tagRules = cleanedRules.length > 0 ? cleanedRules : undefined;
    }

    return cleanRecord(normalized) as T | undefined;
};


export const finalizeScopedMediaFilters = <TMap extends Partial<Record<MediaType, object>>>(mediaFilters: TMap | undefined): TMap | undefined => {
    if (!mediaFilters) return undefined;

    const entries = Object.entries(mediaFilters).map(([type, entry]) => [
        type,
        entry ? cleanScopedEntry(entry as object) : undefined,
    ]);

    return cleanRecord(Object.fromEntries(entries)) as TMap | undefined;
};


export const CLEARED_PERSONAL_COMMON_FILTERS = Object
    .fromEntries(PERSONAL_COMMON_FILTER_KEYS.map(key => [key, undefined])) as Record<(typeof PERSONAL_COMMON_FILTER_KEYS)[number], undefined>;


export const scopeMediaFiltersToTypes = <TMap extends Partial<Record<MediaType, object>>>(
    mediaFilters: TMap | undefined,
    allowedTypes: readonly MediaType[],
): TMap | undefined => {
    if (!mediaFilters) return undefined;

    const allowed = new Set(allowedTypes);
    const entries = Object.entries(mediaFilters).filter(([type]) => allowed.has(type as MediaType));

    return entries.length > 0 ? Object.fromEntries(entries) as TMap : undefined;
};


export const pruneFiltersForMediaTypes = <TMap extends Partial<Record<MediaType, object>>>(
    filters: { status?: Status[]; mediaFilters?: TMap },
    mediaTypes: readonly MediaType[] | undefined,
): { status?: Status[]; mediaFilters?: TMap } => {
    if (!mediaTypes?.length) return {};

    const allowedStatuses = new Set(getAvailableMediaStatuses(mediaTypes));
    const nextStatus = filters.status?.filter(status => allowedStatuses.has(status));

    return {
        ...(filters.status !== undefined && filters.status.length !== (nextStatus?.length ?? 0) && {
            status: nextStatus?.length ? nextStatus : undefined,
        }),
        ...(filters.mediaFilters && {
            mediaFilters: scopeMediaFiltersToTypes(filters.mediaFilters, mediaTypes),
        }),
    };
};


const getPersonalMetadataKeys = (mediaType: MediaType): Set<string> => {
    const filters = getMediaDefinition(mediaType).filters;
    return new Set<string>("personalMetadata" in filters ? filters.personalMetadata : []);
};


export const stripPersonalScopedFilters = (mediaFilters: ScopedMediaFilters | undefined): ScopedMediaFilters | undefined => {
    if (!mediaFilters) return undefined;

    const cleanedEntries = Object.entries(mediaFilters).map(([type, entry]) => {
        if (!entry) return [type, undefined];

        const personalKeys = getPersonalMetadataKeys(type as MediaType);
        const { tags: _t, tagsMatch: _tm, ...rest } = entry as ScopedMediaFilterValues;
        const catalogFields = Object.fromEntries(Object.entries(rest).filter(([key]) => !personalKeys.has(key)));

        return [type, catalogFields];
    });

    return finalizeScopedMediaFilters(Object.fromEntries(cleanedEntries) as ScopedMediaFilters);
};


export const toggleFacetValue = (
    selected: readonly string[],
    value: string,
    maxValues = MAX_MEDIA_FILTER_VALUES,
): string[] | null => {
    if (selected.includes(value)) {
        return selected.filter(v => v !== value);
    }
    if (selected.length >= maxValues) return null;
    return [...selected, value];
};


export const mergeScopedMediaFilter = <TMap extends Partial<Record<MediaType, object>>>(
    mediaFilters: TMap | undefined,
    mediaType: MediaType,
    next: Partial<NonNullable<TMap[MediaType]>>,
): TMap | undefined => {
    const merged = { ...mediaFilters?.[mediaType], ...next } as NonNullable<TMap[MediaType]>;
    const entry = cleanScopedEntry(merged);
    const result = { ...mediaFilters, [mediaType]: entry };

    return cleanRecord(result as Record<string, unknown>) as TMap | undefined;
};


export const renameTagInScopedFilters = (
    mediaFilters: ScopedMediaFilters | undefined,
    mediaType: MediaType,
    oldName: string,
    newName?: string,
): ScopedMediaFilters | undefined => {
    const scoped = mediaFilters?.[mediaType];
    if (!scoped?.tags?.includes(oldName)) return mediaFilters;

    const nextTags = scoped.tags.flatMap(name =>
        name === oldName ? (newName ? [newName] : []) : [name],
    );

    return mergeScopedMediaFilter(mediaFilters, mediaType, { tags: nextTags });
};


export const updateScopedFieldMatch = (
    scoped: Pick<ScopedMediaFilterValues, "match">,
    field: ScopedMediaFieldKey,
    mode: MediaFilterMatch,
): { match?: ScopedMediaMatchMap } => ({
    match: cleanRecord({ ...scoped.match, [field]: mode === "any" ? undefined : mode }),
});


export const removeMediaBrowseFilter = (
    filters: Pick<MediaBrowseFilters, "mediaFilters">,
    key: MediaBrowseFilterKey,
    scope?: MediaBrowseFilterScope,
): Partial<MediaBrowseFilters> & { hideCommon?: undefined } => {
    if (!scope) {
        if (key === "flags") return { favorite: undefined, comment: undefined, hideCommon: undefined };
        if (key === "ratingRange") return { minRating: undefined, maxRating: undefined };
        if (key === "releaseYearRange") return { minReleaseYear: undefined, maxReleaseYear: undefined };
        return { [key]: undefined };
    }

    return {
        mediaFilters: mergeScopedMediaFilter(filters.mediaFilters, scope.mediaType, { [scope.field]: undefined }),
    };
};


export const getMediaFilterDefinitions = <T extends MediaType>(mediaType: T) => {
    const definition = getMediaDefinition(mediaType);
    const presentation = getMediaConfig(mediaType).metadataFilters;
    const personalKeys = getPersonalMetadataKeys(mediaType);
    const searchableKeys = new Set<string>(definition.filters.searchableMetadata ?? []);
    const keys = Object.keys(definition.filters.metadata) as MediaFilterKeyFor<T>[];

    return keys.map(key => ({
        key,
        ...presentation[key],
        personal: personalKeys.has(key),
        type: (searchableKeys.has(key) ? "search" : "checkbox") as "search" | "checkbox",
    }));
};


export const formatRangeBand = (
    min: number | undefined,
    max: number | undefined,
    labels: { both: (min: number, max: number) => string; min: (min: number) => string; max: (max: number) => string },
): string | undefined => {
    const hasMin = min !== undefined && Number.isFinite(min);
    const hasMax = max !== undefined && Number.isFinite(max);

    if (hasMin && hasMax) return labels.both(min, max);
    if (hasMin) return labels.min(min);
    if (hasMax) return labels.max(max);

    return undefined;
};


export const countScopedMediaFilters = (scoped: ScopedMediaFilterValues | undefined): number => {
    if (!scoped) return 0;

    let total = 0;
    for (const [key, value] of Object.entries(scoped)) {
        if (key === "tagsMatch" || key === "match") continue;
        if (Array.isArray(value)) total += value.length;
    }

    return total;
};


export const countAdvancedBrowseFilters = (
    filters: Partial<AdvancedBrowseFilters>,
    { includeStatus = false, personal = true, allowHideCommon = true }: {
        includeStatus?: boolean;
        personal?: boolean;
        allowHideCommon?: boolean;
    } = {},
): number => {
    const effectiveMediaFilters = personal ? filters.mediaFilters : stripPersonalScopedFilters(filters.mediaFilters);
    const scopedCount = Object.values(effectiveMediaFilters ?? {}).reduce((sum, entry) => sum + countScopedMediaFilters(entry), 0);

    return scopedCount
        + (personal && includeStatus ? (filters.status?.length ?? 0) : 0)
        + (personal ? Number(filters.favorite === true) : 0)
        + (personal ? Number(filters.comment === true) : 0)
        + (personal ? Number(filters.minRating !== undefined || filters.maxRating !== undefined) : 0)
        + Number(filters.minReleaseYear !== undefined || filters.maxReleaseYear !== undefined)
        + (personal ? Number(isActivityFilterActive(filters.activity)) : 0)
        + (personal && allowHideCommon ? Number(!!filters.hideCommon) : 0);
};


export const formatActivityFilterLabel = (activity: MediaActivityFilter): string => {
    if (activity.year !== undefined) {
        return `Active in ${activity.year}`;
    }

    const startLabel = activity.startMonth ? formatMonthYear(activity.startMonth, { month: "short" }) : undefined;
    const endLabel = activity.endMonth ? formatMonthYear(activity.endMonth, { month: "short" }) : undefined;

    if (startLabel && endLabel) {
        return startLabel === endLabel ? `Active in ${startLabel}` : `Active ${startLabel}–${endLabel}`;
    }

    if (startLabel) return `Active from ${startLabel}`;
    if (endLabel) return `Active through ${endLabel}`;

    return "Active";
};


export const getMediaFilterGroups = (
    filters: Partial<Record<MediaType, ScopedMediaFilterValues & { excludeTags?: string[] }>> = {},
    { singleMediaType }: { singleMediaType?: MediaType } = {},
) => {
    return Object.entries(filters).flatMap(([type, metadata]) => {
        if (!metadata) return [];

        const mediaType = type as MediaType;
        const hidePrefix = singleMediaType === mediaType;
        const prefix = hidePrefix ? "" : `${capitalize(mediaType)} · `;

        const fieldDefs = [
            ...getMediaFilterDefinitions(mediaType),
            { key: "genres" as const, title: "Genres", render: undefined },
        ];

        const groups: {
            label: string;
            fieldLabel: string;
            matchAll: boolean;
            mediaType: MediaType;
            field: ScopedMediaArrayFilterKey | "excludeTags";
            items: { value: string; label: string }[];
        }[] = [];

        for (const filter of fieldDefs) {
            const values = metadata[filter.key];
            if (!values?.length) continue;

            const fieldLabel = `${prefix}${filter.title}`;
            groups.push({
                mediaType,
                fieldLabel,
                field: filter.key,
                label: fieldLabel,
                matchAll: metadata.match?.[filter.key] === "all",
                items: values.map(value => ({ value, label: filter.render ? filter.render(value) : value })),
            });
        }

        if (metadata.tags?.length) {
            const fieldLabel = `${prefix}Tags`;
            groups.push({
                mediaType,
                fieldLabel,
                field: "tags",
                label: fieldLabel,
                matchAll: metadata.tagsMatch === "all",
                items: metadata.tags.map(value => ({ value, label: value })),
            });
        }

        if (metadata.excludeTags?.length) {
            groups.push({
                mediaType,
                matchAll: false,
                field: "excludeTags",
                fieldLabel: `${prefix}Tags`,
                label: `${prefix}Exclude tags`,
                items: metadata.excludeTags.map(value => ({ value, label: value })),
            });
        }

        return groups;
    });
};
