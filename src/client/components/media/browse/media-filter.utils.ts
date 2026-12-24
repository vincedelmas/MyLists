import {pick} from "@/shared/utils/arrays-objects";
import {MediaType, Status} from "@/shared/utils/enums";
import {isActivityFilterActive} from "@/shared/utils/media/activity";
import {getMediaConfig} from "@/client/components/media/media-config";
import {getMediaDefinition, type MediaFilterKeyFor} from "@/shared/media-definitions/definition.registry";
import {
    getAvailableMediaStatuses,
    PERSONAL_FLAG_FILTERS,
    ROLLING_DATE_FILTERS,
} from "@/client/components/media/browse/media-browse.config";
import {
    mediaBrowseFiltersBaseSchema,
    getPersonalMetadataKeys,
    stripPersonalScopedFilters,
    type MediaBrowseFilters,
    type ScopedMediaFilters,
    type ScopedMediaFilterValues,
} from "@/shared/schemas/media-filters.schema";


export type AdvancedBrowseFilters = Omit<MediaBrowseFilters, "page" | "search" | "mediaType" | "library" | "sorting"> & { hideCommon?: boolean };
export type BrowseFilterPatch = Partial<Omit<MediaBrowseFilters, "page" | "sorting">> & { hideCommon?: boolean };


const NON_ADVANCED_BROWSE_KEYS = new Set(["page", "search", "mediaType", "library", "sorting", "mediaFilters"]);

export const EMPTY_ADVANCED_FILTERS: AdvancedBrowseFilters = {
    ...Object.fromEntries(
        Object.keys(mediaBrowseFiltersBaseSchema.shape)
            .filter(key => !NON_ADVANCED_BROWSE_KEYS.has(key))
            .map(key => [key, undefined]),
    ),
    hideCommon: undefined,
    mediaFilters: undefined,
} as AdvancedBrowseFilters;


export const CLEARED_PERSONAL_FLAG_FILTERS = Object
    .fromEntries(PERSONAL_FLAG_FILTERS.map(flag => [flag.key, undefined])) as Record<(typeof PERSONAL_FLAG_FILTERS)[number]["key"], undefined>;


const ADVANCED_FILTER_KEYS = Object.keys(EMPTY_ADVANCED_FILTERS) as (keyof AdvancedBrowseFilters)[];


export const pickAdvancedBrowseFilters = (filters: Partial<AdvancedBrowseFilters>): AdvancedBrowseFilters => {
    return pick(filters, ADVANCED_FILTER_KEYS);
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


export const mergeScopedMediaFilter = (
    mediaFilters: ScopedMediaFilters | undefined,
    mediaType: MediaType,
    next: Partial<ScopedMediaFilterValues>,
): ScopedMediaFilters | undefined => {
    const merged: Record<string, unknown> = { ...mediaFilters?.[mediaType], ...next };

    if (merged.match && typeof merged.match === "object") {
        merged.match = cleanRecord(Object.fromEntries(
            Object.entries(merged.match as Record<string, unknown>).filter(([field, mode]) => {
                if (!mode || mode === "any") return false;
                const values = merged[field];
                return Array.isArray(values) && values.length > 0;
            }),
        ));
    }

    if (merged.tagsMatch === "any" || !Array.isArray(merged.tags) || merged.tags.length === 0) {
        merged.tagsMatch = undefined;
    }

    return cleanRecord({ ...mediaFilters, [mediaType]: cleanRecord(merged) }) as ScopedMediaFilters | undefined;
};


export const scopeMediaFiltersToTypes = (
    mediaFilters: ScopedMediaFilters | undefined,
    allowedTypes: readonly MediaType[],
): ScopedMediaFilters | undefined => {
    if (!mediaFilters) return undefined;

    const allowed = new Set(allowedTypes);
    const entries = Object.entries(mediaFilters).filter(([type]) => allowed.has(type as MediaType));

    return entries.length > 0 ? Object.fromEntries(entries) as ScopedMediaFilters : undefined;
};


export const pruneFiltersForMediaTypes = (
    filters: { status?: Status[]; mediaFilters?: ScopedMediaFilters },
    mediaTypes: readonly MediaType[] | undefined,
): { status?: Status[]; mediaFilters?: ScopedMediaFilters } => {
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


export const getMediaFilterDefinitions = <T extends MediaType>(mediaType: T) => {
    const definition = getMediaDefinition(mediaType);
    const presentation = getMediaConfig(mediaType).metadataFilters;
    const personalKeys = getPersonalMetadataKeys(mediaType);
    const searchableKeys = new Set<string>(definition.filters.searchableMetadata);
    const keys = Object.keys(definition.filters.metadata) as MediaFilterKeyFor<T>[];

    return keys.map(key => ({
        key,
        ...presentation[key],
        personal: personalKeys.has(key),
        type: (searchableKeys.has(key) ? "search" : "checkbox") as "search" | "checkbox",
    }));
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

    const flagCount = personal
        ? PERSONAL_FLAG_FILTERS.filter(flag => filters[flag.key] !== undefined).length
        : 0;
    const rollingCount = personal
        ? ROLLING_DATE_FILTERS.filter(rolling => filters[rolling.key] !== undefined).length
        : 0;

    return scopedCount
        + (personal && includeStatus ? (filters.status?.length ?? 0) : 0)
        + flagCount
        + (personal ? Number(filters.minRating !== undefined || filters.maxRating !== undefined) : 0)
        + Number(filters.minReleaseYear !== undefined || filters.maxReleaseYear !== undefined)
        + rollingCount
        + (personal ? Number(isActivityFilterActive(filters.activity)) : 0)
        + (personal && allowHideCommon ? Number(!!filters.hideCommon) : 0);
};
