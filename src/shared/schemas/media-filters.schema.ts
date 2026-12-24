import * as z from "zod";
import {MediaType, Status} from "@/shared/utils/enums";
import {MEDIA_CATALOG_SORT_KEYS, MEDIA_SORT_KEYS} from "@/shared/media-definitions/base/media-sorting";
import {
    coercedBooleanFieldSchema,
    coercedPositiveIntFieldSchema,
    mediaFilterNamesSchema,
    searchValidator,
    SHARED_LINK_TOKEN_REGEX,
    YEAR_MONTH_REGEX,
} from "@/shared/schemas/common.schema";
import {
    DYNAMIC_LIST_MAX_RELATIVE_MONTHS,
    DYNAMIC_LIST_MIN_RELATIVE_MONTHS,
    MAX_ACTIVITY_YEAR,
    MAX_PAGINATION_PAGE,
    MEDIA_FILTER_NAME_MAX_LENGTH,
    MEDIA_RATING_MAX,
    MEDIA_RATING_MIN,
    MIN_ACTIVITY_YEAR,
} from "@/shared/utils/constants";
import {
    ALL_MEDIA_TYPES,
    getMediaDefinition,
    getMultiValueMediaFilterKeys,
    SEARCHABLE_MEDIA_METADATA_KEYS,
    type MediaMetadataFilterKey,
    type MediaMetadataFilters,
} from "@/shared/media-definitions/definition.registry";


type RangeFilterValues = {
    minRating?: number;
    maxRating?: number;
    minReleaseYear?: number;
    maxReleaseYear?: number;
    addedBefore?: { monthsAgo: number };
    addedWithin?: { monthsAgo: number };
};

export type MediaDisplay = "grid" | "table";
export type MediaFilterMatch = "any" | "all";
export type MediaBrowseFilters = z.infer<typeof mediaBrowseFiltersBaseSchema>;
export type MediaActivityFilter = NonNullable<MediaBrowseFilters["activity"]>;
export type ScopedMediaFilters = NonNullable<MediaBrowseFilters["mediaFilters"]>;
export type MediaCommonFilters = Omit<MediaBrowseFilters, "mediaFilters" | "page" | "mediaType" | "library" | "sorting">;
export type MediaCatalogBrowseFilters = Pick<MediaBrowseFilters, "page" | "search" | "library"> & {
    sorting?: "default" | (typeof MEDIA_CATALOG_SORT_KEYS)[number];
};
export type ScopedMediaFilterValues = MediaMetadataFilters & {
    tags?: string[];
    genres?: string[];
    tagsMatch?: MediaFilterMatch;
    match?: Partial<Record<"genres" | MediaMetadataFilterKey, MediaFilterMatch>>;
};
export type MediaFilterAutocomplete = z.infer<typeof mediaFilterAutocompleteSchema>;


const intRange = (min: number, max: number, error: string) =>
    z.number({ error }).int(error).min(min, error).max(max, error);

const strictNumericCoerce = <T extends z.ZodType<number>>(schema: T) => z.preprocess(value => {
    if (typeof value !== "string") return value;
    const trimmed = value.trim();
    return trimmed === "" ? Number.NaN : Number(trimmed);
}, schema);


const getInvalidRanges = (v: RangeFilterValues) => {
    const invalid: [keyof RangeFilterValues, keyof RangeFilterValues, string][] = [];
    if (v.minRating !== undefined && v.maxRating !== undefined && v.minRating > v.maxRating) {
        invalid.push(["minRating", "maxRating", "Minimum rating cannot exceed maximum rating."]);
    }
    if (v.minReleaseYear !== undefined && v.maxReleaseYear !== undefined && v.minReleaseYear > v.maxReleaseYear) {
        invalid.push(["minReleaseYear", "maxReleaseYear", "First release year cannot exceed last release year."]);
    }
    if (v.addedBefore && v.addedWithin && v.addedBefore.monthsAgo >= v.addedWithin.monthsAgo) {
        invalid.push(["addedBefore", "addedWithin", "The added-before age must be shorter than the added-within period."]);
    }
    return invalid;
};

export const withMediaRangeRefinements = <TSchema extends z.ZodType<RangeFilterValues>>(schema: TSchema) =>
    schema.superRefine((v, ctx) => {
        for (const [, upper, message] of getInvalidRanges(v)) {
            ctx.addIssue({ code: "custom", path: [upper], message });
        }
    });

const sanitizeMediaRangeFilters = <T extends RangeFilterValues>(filters: T): T => {
    const invalid = getInvalidRanges(filters);
    if (invalid.length === 0) return filters;

    const next = { ...filters };
    for (const [lo, hi] of invalid) {
        delete next[lo];
        delete next[hi];
    }
    return next;
};


const buildCommonMediaFilters = <TCoerce extends boolean>(coerce: TCoerce) => {
    const bool = (coerce ? coercedBooleanFieldSchema : z.boolean()) as TCoerce extends true ? typeof coercedBooleanFieldSchema : z.ZodBoolean;
    const num = <T extends z.ZodType<number>>(schema: T) =>
        (coerce ? strictNumericCoerce(schema) : schema) as TCoerce extends true ? z.ZodPipe<z.ZodTransform<unknown, unknown>, T> : T;

    const ratingError = `Enter a rating between ${MEDIA_RATING_MIN} and ${MEDIA_RATING_MAX}.`;
    const rating = z.number({ error: ratingError }).min(MEDIA_RATING_MIN, ratingError).max(MEDIA_RATING_MAX, ratingError);
    const releaseYear = intRange(1, 9999, "Enter a valid year (1–9999).");
    const activityMonth = z.string()
        .regex(YEAR_MONTH_REGEX, "Use YYYY-MM format.")
        .refine(value => Number(value.slice(0, 4)) >= MIN_ACTIVITY_YEAR, `Use a month from ${MIN_ACTIVITY_YEAR} onward.`);

    const months = z.strictObject({
        monthsAgo: num(intRange(
            DYNAMIC_LIST_MIN_RELATIVE_MONTHS,
            DYNAMIC_LIST_MAX_RELATIVE_MONTHS,
            `Enter whole months between ${DYNAMIC_LIST_MIN_RELATIVE_MONTHS} and ${DYNAMIC_LIST_MAX_RELATIVE_MONTHS}.`,
        )).describe("Rolling UTC calendar-month cutoff with month ends clamped; unknown dates are excluded."),
    });
    const activity = z.strictObject({
        endMonth: activityMonth.optional().describe("Inclusive upper YYYY-MM activity month bound."),
        startMonth: activityMonth.optional().describe("Inclusive lower YYYY-MM activity month bound."),
        year: num(z.number().int().min(MIN_ACTIVITY_YEAR).max(MAX_ACTIVITY_YEAR))
            .optional()
            .describe("Inclusive calendar year based on recorded non-hidden activity."),
    })
        .refine(v => v.year === undefined || (v.startMonth === undefined && v.endMonth === undefined), {
            error: "Choose either a year or a month range.", path: ["year"],
        }).refine(v => !v.startMonth || !v.endMonth || v.startMonth <= v.endMonth, {
            error: "Start month must be on or before end month.", path: ["endMonth"],
        });

    return {
        search: (coerce ? z.string() : z.string().trim().min(1).max(MEDIA_FILTER_NAME_MAX_LENGTH))
            .describe("Case-insensitive literal substring of the catalog title."),
        status: z.array(z.enum(Status))
            .min(1)
            .max(Object.keys(Status).length)
            .refine(statuses => new Set(statuses).size === statuses.length, "Choose each status once.")
            .describe("Match any selected status; omit for any status."),
        rated: bool.describe("Whether a user rating is set; zero counts as rated."),
        comment: bool.describe("Whether the entry has a nonblank user comment."),
        favorite: bool,
        activity,
        addedBefore: months.describe("Added before the cutoff, regardless of time spent in the current status."),
        addedWithin: months.describe("Added at or after the cutoff, regardless of time spent in the current status."),
        updatedBefore: months.describe("Last updated before the cutoff."),
        minReleaseYear: num(releaseYear).describe("Inclusive lower release-year bound; unknown release dates are excluded."),
        maxReleaseYear: num(releaseYear).describe("Inclusive upper release-year bound; unknown release dates are excluded."),
        minRating: num(rating),
        maxRating: num(rating),
    };
};

export const strictCommonMediaFilters = buildCommonMediaFilters(false);


const buildScopedMediaEntry = (mediaType: MediaType) => {
    const matchMode = z.enum(["any", "all"]);
    const matchKeys = ["genres", ...getMultiValueMediaFilterKeys(mediaType)];
    return z.strictObject({
        ...getMediaDefinition(mediaType).filters.metadata,
        match: z.strictObject(Object.fromEntries(matchKeys.map(key => [key, matchMode]))).partial(),
        genres: mediaFilterNamesSchema,
        tags: mediaFilterNamesSchema,
        tagsMatch: matchMode,
    }).partial();
};

export const mediaBrowseFiltersBaseSchema = withMediaRangeRefinements(z.strictObject({
    ...buildCommonMediaFilters(true),
    mediaFilters: z.strictObject(
        Object.fromEntries(ALL_MEDIA_TYPES.map(t => [t, buildScopedMediaEntry(t)])) as Record<MediaType, ReturnType<typeof buildScopedMediaEntry>>,
    ).partial(),
    page: coercedPositiveIntFieldSchema.max(MAX_PAGINATION_PAGE),
    mediaType: z.enum(MediaType),
    library: z.enum(["in", "out"]),
    sorting: z.enum(["default", ...MEDIA_SORT_KEYS]),
}).partial());


const PERSONAL_COMMON_FILTER_KEYS = [
    "status", "favorite", "rated", "comment", "minRating", "maxRating", "activity", "addedBefore", "addedWithin", "updatedBefore",
] as const satisfies readonly (keyof MediaCommonFilters)[];

export const CLEARED_PERSONAL_COMMON_FILTERS = Object
    .fromEntries(PERSONAL_COMMON_FILTER_KEYS.map(key => [key, undefined])) as Record<(typeof PERSONAL_COMMON_FILTER_KEYS)[number], undefined>;


export const mediaFilterAutocompleteSchema = z.object({
    mediaType: z.enum(MediaType),
    field: z.enum(SEARCHABLE_MEDIA_METADATA_KEYS),
    query: z.string().trim().min(2).max(MEDIA_FILTER_NAME_MAX_LENGTH),
});

export const mediaFilterSearchSchema = mediaFilterAutocompleteSchema.extend({
    source: z.discriminatedUnion("type", [
        z.strictObject({ type: z.literal("dynamicList"), listId: coercedPositiveIntFieldSchema }),
        z.strictObject({ type: z.literal("shared"), token: z.string().trim().regex(SHARED_LINK_TOKEN_REGEX) }),
        z.strictObject({ type: z.literal("collection"), collectionId: coercedPositiveIntFieldSchema, library: z.enum(["in", "out"]).optional() }),
        z.strictObject({
            type: z.literal("activity"),
            username: z.string(),
            view: z.enum(["month", "year"]).default("month"),
            year: coercedPositiveIntFieldSchema.min(MIN_ACTIVITY_YEAR).max(MAX_ACTIVITY_YEAR),
            month: coercedPositiveIntFieldSchema.min(1).max(12),
            hiddenOnly: coercedBooleanFieldSchema.default(false),
        }),
    ]),
});


type SafeFieldParsers = Record<string, (raw: unknown) => unknown>;
type ParsedExtra<TExtra extends SafeFieldParsers> = { [K in keyof TExtra]: ReturnType<TExtra[K]> };
type OptionalKeys<T> = { [K in keyof T]-?: undefined extends T[K] ? K : never }[keyof T];
type PartialUndefined<T> = { [K in Exclude<keyof T, OptionalKeys<T>>]: T[K] } & { [K in OptionalKeys<T>]?: T[K] };
type SafeBrowseOutput<TShape extends z.ZodRawShape, TExtra extends SafeFieldParsers> =
    PartialUndefined<Omit<{ [K in keyof TShape]: z.output<TShape[K]> } & { display?: MediaDisplay }, keyof TExtra> & ParsedExtra<TExtra>>;

export const safeBrowseSearch = <
    TShape extends z.ZodRawShape,
    TExtra extends SafeFieldParsers = Record<never, never>,
>(schema: z.ZodObject<TShape>, extra?: TExtra) => searchValidator<SafeBrowseOutput<TShape, TExtra>>((raw) => {
    const result: Record<string, unknown> = {};
    for (const [key, field] of Object.entries(schema.shape)) {
        if (extra && key in extra) continue;
        const parsed = (field as z.ZodType).safeParse(raw[key]);
        if (parsed.success) {
            result[key] = parsed.data;
        }
        else {
            const fallback = (field as z.ZodType).safeParse(undefined);
            result[key] = fallback.success ? fallback.data : undefined;
        }
    }

    result.display = raw.display === "grid" || raw.display === "table" ? raw.display : undefined;
    if (extra) {
        for (const [key, parse] of Object.entries(extra)) {
            result[key] = parse(raw[key]);
        }
    }

    return sanitizeMediaRangeFilters(result) as SafeBrowseOutput<TShape, TExtra>;
});


export const getPersonalMetadataKeys = (mediaType: MediaType): Set<string> => {
    const filters = getMediaDefinition(mediaType).filters;
    return new Set<string>("personalMetadata" in filters ? filters.personalMetadata : []);
};

export const stripPersonalScopedFilters = (mediaFilters: ScopedMediaFilters | undefined): ScopedMediaFilters | undefined => {
    if (!mediaFilters) return undefined;

    const cleanedEntries = Object.entries(mediaFilters).flatMap(([type, entry]) => {
        if (!entry) return [];
        const personalKeys = getPersonalMetadataKeys(type as MediaType);
        const { tags: _t, tagsMatch: _tm, match, ...rest } = entry as ScopedMediaFilterValues;
        const catalogFields: Record<string, unknown> = Object.fromEntries(
            Object.entries(rest).filter(([k, v]) => !personalKeys.has(k) && v !== undefined && (!Array.isArray(v) || v.length > 0)),
        );

        const cleanedMatch = match && Object.fromEntries(
            Object.entries(match).filter(([k, mode]) => !personalKeys.has(k) && mode && mode !== "any" && k in catalogFields),
        );
        if (cleanedMatch && Object.keys(cleanedMatch).length > 0) catalogFields.match = cleanedMatch;

        return Object.keys(catalogFields).length > 0 ? [[type, catalogFields] as const] : [];
    });

    return cleanedEntries.length > 0 ? Object.fromEntries(cleanedEntries) as ScopedMediaFilters : undefined;
};
