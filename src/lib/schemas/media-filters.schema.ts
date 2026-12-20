import * as z from "zod";
import {type MediaType, Status} from "@/lib/utils/enums";
import {MEDIA_CATALOG_SORT_KEYS, MEDIA_SORT_KEYS} from "@/lib/media-definitions/base/media-sorting";
import {
    coercedBooleanFieldSchema,
    coercedPageFieldSchema,
    mediaFilterNamesSchema,
    mediaTypeFieldSchema,
    yearMonthSchema,
} from "@/lib/schemas/common.schema";
import {
    DYNAMIC_LIST_MAX_RELATIVE_MONTHS,
    DYNAMIC_LIST_MIN_RELATIVE_MONTHS,
    MAX_ACTIVITY_YEAR,
    MEDIA_FILTER_NAME_MAX_LENGTH,
    MEDIA_RATING_MAX,
    MEDIA_RATING_MIN,
    MIN_ACTIVITY_YEAR,
} from "@/lib/utils/constants";
import {
    ALL_MEDIA_TYPES,
    getMediaDefinition,
    getMultiValueMediaFilterKeys,
    SEARCHABLE_MEDIA_METADATA_KEYS,
    type MediaMetadataFilterKey,
    type MediaMetadataFilters,
} from "@/lib/media-definitions/definition.registry";


type RangeFilterValues = {
    minRating?: number;
    maxRating?: number;
    minReleaseYear?: number;
    maxReleaseYear?: number;
    addedBefore?: { monthsAgo: number };
    addedWithin?: { monthsAgo: number };
};

export type MediaFilterMatch = z.infer<typeof mediaFilterMatchSchema>;
export type MediaActivityFilter = z.infer<typeof mediaActivityFilterSchema>;
export type MediaCommonFilters = Omit<z.infer<typeof mediaBrowseCommonFiltersSchema>, "mediaFilters">;
export type ScopedMediaFilters = z.infer<typeof scopedMediaFiltersSchema>;
export type MediaBrowseFilters = z.infer<typeof mediaBrowseFiltersBaseSchema>;
export type MediaCatalogBrowseFilters = z.infer<typeof mediaCatalogBrowseFiltersSchema>;
export type ScopedMediaFilterValues = MediaMetadataFilters & {
    tags?: string[];
    genres?: string[];
    tagsMatch?: MediaFilterMatch;
    match?: Partial<Record<"genres" | MediaMetadataFilterKey, MediaFilterMatch>>;
};


const intRange = (min: number, max: number, error: string) =>
    z.number({ error }).int(error).min(min, error).max(max, error);

const strictNumericCoerce = <T extends z.ZodType<number>>(schema: T) => z.preprocess(value => {
    if (typeof value !== "string") return value;
    const trimmed = value.trim();
    return trimmed === "" ? Number.NaN : Number(trimmed);
}, schema);

const RATING_RANGE_ERROR = `Enter a rating between ${MEDIA_RATING_MIN} and ${MEDIA_RATING_MAX}.`;
const mediaRatingFilterSchema = z.number({ error: RATING_RANGE_ERROR })
    .min(MEDIA_RATING_MIN, RATING_RANGE_ERROR)
    .max(MEDIA_RATING_MAX, RATING_RANGE_ERROR);
const mediaReleaseYearValueSchema = intRange(1, 9999, "Enter a valid year (1–9999).");
const relativeMonthsValueSchema = intRange(
    DYNAMIC_LIST_MIN_RELATIVE_MONTHS,
    DYNAMIC_LIST_MAX_RELATIVE_MONTHS,
    `Enter whole months between ${DYNAMIC_LIST_MIN_RELATIVE_MONTHS} and ${DYNAMIC_LIST_MAX_RELATIVE_MONTHS}.`,
);
const activityYearValueSchema = z.number().int().min(MIN_ACTIVITY_YEAR).max(MAX_ACTIVITY_YEAR);
const activityMonthSchema = yearMonthSchema.refine(
    value => Number(value.slice(0, 4)) >= MIN_ACTIVITY_YEAR,
    `Use a month from ${MIN_ACTIVITY_YEAR} onward.`,
);
const mediaStatusListSchema = z.array(z.enum(Status))
    .min(1)
    .max(Object.keys(Status).length)
    .refine(statuses => new Set(statuses).size === statuses.length, "Choose each status once.");
const mediaFilterMatchSchema = z.enum(["any", "all"]);

export const mediaDisplayEnumSchema = z.enum(["grid", "table"]);
export const mediaDisplayFieldSchema = mediaDisplayEnumSchema.optional().catch(undefined);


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

    const cleared = Object.fromEntries(invalid.flatMap(([lo, hi]) => [[lo, undefined], [hi, undefined]]));
    return { ...filters, ...cleared };
};


const buildCommonMediaFilters = <TCoerce extends boolean>(coerce: TCoerce) => {
    const bool = (coerce ? coercedBooleanFieldSchema : z.boolean()) as TCoerce extends true ? typeof coercedBooleanFieldSchema : z.ZodBoolean;
    const num = <T extends z.ZodType<number>>(schema: T) =>
        (coerce ? strictNumericCoerce(schema) : schema) as TCoerce extends true ? z.ZodPipe<z.ZodTransform<unknown, unknown>, T> : T;

    const months = z.strictObject({
        monthsAgo: num(relativeMonthsValueSchema)
            .describe("Rolling UTC calendar-month cutoff with month ends clamped; unknown dates are excluded."),
    });
    const activity = z.strictObject({
        endMonth: activityMonthSchema.optional().describe("Inclusive upper YYYY-MM activity month bound."),
        startMonth: activityMonthSchema.optional().describe("Inclusive lower YYYY-MM activity month bound."),
        year: num(activityYearValueSchema).optional().describe("Inclusive calendar year based on recorded non-hidden activity."),
    })
        .refine(v => v.year === undefined || (v.startMonth === undefined && v.endMonth === undefined), {
            error: "Choose either a year or a month range.", path: ["year"],
        }).refine(v => !v.startMonth || !v.endMonth || v.startMonth <= v.endMonth, {
            error: "Start month must be on or before end month.", path: ["endMonth"],
        });

    return {
        search: (coerce ? z.string() : z.string().trim().min(1).max(MEDIA_FILTER_NAME_MAX_LENGTH))
            .describe("Case-insensitive literal substring of the catalog title."),
        status: mediaStatusListSchema.describe("Match any selected status; omit for any status."),
        rated: bool.describe("Whether a user rating is set; zero counts as rated."),
        comment: bool.describe("Whether the entry has a nonblank user comment."),
        favorite: bool,
        activity,
        addedBefore: months.describe("Added before the cutoff, regardless of time spent in the current status."),
        addedWithin: months.describe("Added at or after the cutoff, regardless of time spent in the current status."),
        updatedBefore: months.describe("Last updated before the cutoff."),
        minReleaseYear: num(mediaReleaseYearValueSchema).describe("Inclusive lower release-year bound; unknown release dates are excluded."),
        maxReleaseYear: num(mediaReleaseYearValueSchema).describe("Inclusive upper release-year bound; unknown release dates are excluded."),
        minRating: num(mediaRatingFilterSchema),
        maxRating: num(mediaRatingFilterSchema),
    };
};

export const commonMediaFilters = buildCommonMediaFilters(true);
export const strictCommonMediaFilters = buildCommonMediaFilters(false);
export const mediaActivityFilterSchema = commonMediaFilters.activity;

export const mediaRangeFilterSchema = withMediaRangeRefinements(z.strictObject({
    minRating: mediaRatingFilterSchema,
    maxRating: mediaRatingFilterSchema,
    minReleaseYear: mediaReleaseYearValueSchema,
    maxReleaseYear: mediaReleaseYearValueSchema,
}).partial());

export const mediaRollingDateFilterSchema = withMediaRangeRefinements(z.strictObject({
    addedBefore: commonMediaFilters.addedBefore,
    addedWithin: commonMediaFilters.addedWithin,
    updatedBefore: commonMediaFilters.updatedBefore,
}).partial());


const PERSONAL_COMMON_FILTER_KEYS = [
    "status", "favorite", "rated", "comment", "minRating", "maxRating", "activity", "addedBefore", "addedWithin", "updatedBefore",
] as const satisfies readonly (keyof MediaCommonFilters)[];

export const CLEARED_PERSONAL_COMMON_FILTERS = Object
    .fromEntries(PERSONAL_COMMON_FILTER_KEYS.map(key => [key, undefined])) as Record<(typeof PERSONAL_COMMON_FILTER_KEYS)[number], undefined>;


const buildScopedMediaEntry = (mediaType: MediaType) => {
    const matchKeys = ["genres", ...getMultiValueMediaFilterKeys(mediaType)];
    return z.strictObject({
        ...getMediaDefinition(mediaType).filters.metadata,
        match: z.strictObject(Object.fromEntries(matchKeys.map(key => [key, mediaFilterMatchSchema]))).partial(),
        genres: mediaFilterNamesSchema,
        tags: mediaFilterNamesSchema,
        tagsMatch: mediaFilterMatchSchema,
    }).partial();
};

export const scopedMediaFiltersSchema = z.strictObject(
    Object.fromEntries(ALL_MEDIA_TYPES.map(t => [t, buildScopedMediaEntry(t)])) as Record<MediaType, ReturnType<typeof buildScopedMediaEntry>>,
).partial();

export const mediaBrowseCommonFiltersSchema = z.strictObject({
    ...commonMediaFilters,
    mediaFilters: scopedMediaFiltersSchema,
}).partial();

export const mediaBrowseFiltersBaseSchema = mediaBrowseCommonFiltersSchema.extend({
    page: coercedPageFieldSchema.optional(),
    mediaType: mediaTypeFieldSchema.optional(),
    library: z.enum(["in", "out"]).optional(),
    sorting: z.enum(["default", ...MEDIA_SORT_KEYS]).optional(),
});

export const mediaFilterAutocompleteSchema = z.strictObject({
    mediaType: mediaTypeFieldSchema,
    field: z.enum(SEARCHABLE_MEDIA_METADATA_KEYS),
    query: z.string().trim().min(2).max(MEDIA_FILTER_NAME_MAX_LENGTH),
});


type SafeBrowseShape<TShape extends z.ZodRawShape, TExtra extends z.ZodRawShape> =
    Omit<{ [Key in keyof TShape]: z.ZodCatch<TShape[Key]> } & { display: typeof mediaDisplayFieldSchema }, keyof TExtra> & TExtra;

export const toSafeBrowseSearch = <
    TShape extends z.ZodRawShape,
    TExtra extends z.ZodRawShape = Record<never, never>,
>(schema: z.ZodObject<TShape>, extra?: TExtra) => {
    const safeFields = Object.fromEntries(
        Object.entries(schema.shape).map(([key, field]) => [key, (field as z.ZodType).catch(undefined)]),
    );

    return z.object({ ...safeFields, display: mediaDisplayFieldSchema, ...extra } as unknown as SafeBrowseShape<TShape, TExtra>)
        .transform(sanitizeMediaRangeFilters);
};

export const mediaCatalogBrowseFiltersSchema = mediaBrowseFiltersBaseSchema.pick({
    page: true, search: true, library: true, sorting: true,
}).extend({
    sorting: z.enum(["default", ...MEDIA_CATALOG_SORT_KEYS]).optional(),
});

export const mediaCatalogBrowseSearchSchema = toSafeBrowseSearch(mediaCatalogBrowseFiltersSchema);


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
