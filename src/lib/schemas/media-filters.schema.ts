import * as z from "zod";
import {MediaType, Status} from "@/lib/utils/enums";
import {MEDIA_CATALOG_SORT_KEYS, MEDIA_SORT_KEYS} from "@/lib/media-definitions/base/media-sorting";
import {coercedBooleanFieldSchema, coercedPageFieldSchema, mediaFilterNamesSchema} from "@/lib/schemas/common.schema";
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
    type MediaMetadataFilterKey,
    type MediaMetadataFilters,
} from "@/lib/media-definitions/definition.registry";


type RelativeMonthsFilter = { monthsAgo: number };
type RangeFilterValues = {
    minRating?: number;
    maxRating?: number;
    minReleaseYear?: number;
    maxReleaseYear?: number;
    addedBefore?: RelativeMonthsFilter;
    addedWithin?: RelativeMonthsFilter;
};


export type MediaFilterMatch = z.infer<typeof mediaFilterMatchSchema>;
export type MediaActivityFilter = z.infer<typeof mediaActivityFilterSchema>;
export type MediaCommonFilters = { [Key in keyof typeof commonMediaFilters]?: z.infer<(typeof commonMediaFilters)[Key]> };
export type ScopedMediaFilters = z.infer<typeof scopedMediaFiltersSchema>;
export type MediaBrowseFilters = z.infer<typeof mediaBrowseFiltersBaseSchema>;
export type MediaCatalogBrowseFilters = z.infer<typeof mediaCatalogBrowseFiltersSchema>;

export type ScopedMediaFilterValues = MediaMetadataFilters & {
    tags?: string[];
    genres?: string[];
    tagsMatch?: MediaFilterMatch;
    match?: Partial<Record<"genres" | MediaMetadataFilterKey, MediaFilterMatch>>;
};


const RATING_RANGE_ERROR = `Enter a rating between ${MEDIA_RATING_MIN} and ${MEDIA_RATING_MAX}.`;
const RELEASE_YEAR_ERROR = "Enter a valid year (1–9999).";
const RELATIVE_MONTHS_ERROR = `Enter whole months between ${DYNAMIC_LIST_MIN_RELATIVE_MONTHS} and ${DYNAMIC_LIST_MAX_RELATIVE_MONTHS}.`;


const strictNumericCoerce = <T extends z.ZodType<number>>(schema: T): z.ZodType<number> => z.preprocess(value => {
    if (typeof value === "string") {
        const trimmed = value.trim();
        if (trimmed === "") return Number.NaN;
        const parsed = Number(trimmed);
        return Number.isFinite(parsed) ? parsed : Number.NaN;
    }
    return value;
}, schema);


const mediaRatingFilterSchema = z.number({ error: RATING_RANGE_ERROR })
    .min(MEDIA_RATING_MIN, RATING_RANGE_ERROR)
    .max(MEDIA_RATING_MAX, RATING_RANGE_ERROR);

const mediaReleaseYearValueSchema = z.number({ error: RELEASE_YEAR_ERROR })
    .int(RELEASE_YEAR_ERROR)
    .min(1, RELEASE_YEAR_ERROR)
    .max(9999, RELEASE_YEAR_ERROR);

const relativeMonthsValueSchema = z.number({ error: RELATIVE_MONTHS_ERROR })
    .int(RELATIVE_MONTHS_ERROR)
    .min(DYNAMIC_LIST_MIN_RELATIVE_MONTHS, RELATIVE_MONTHS_ERROR)
    .max(DYNAMIC_LIST_MAX_RELATIVE_MONTHS, RELATIVE_MONTHS_ERROR);

const mediaStatusListSchema = z.array(z.enum(Status))
    .min(1)
    .max(Object.keys(Status).length)
    .refine(statuses => new Set(statuses).size === statuses.length, "Choose each status once.");

const activityMonthSchema = z.string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use YYYY-MM format.")
    .refine(
        value => Number(value.slice(0, 4)) >= MIN_ACTIVITY_YEAR,
        `Use a month from ${MIN_ACTIVITY_YEAR} onward.`,
    );

const activityYearValueSchema = z.number().int().min(MIN_ACTIVITY_YEAR).max(MAX_ACTIVITY_YEAR);

const mediaFilterMatchSchema = z.enum(["any", "all"]);

export const mediaDisplayEnumSchema = z.enum(["grid", "table"]);
export const mediaDisplayFieldSchema = mediaDisplayEnumSchema.optional().catch(undefined);


export const withMediaRangeRefinements = <TSchema extends z.ZodType<RangeFilterValues>>(schema: TSchema) => schema
    .refine(v => v.minRating === undefined || v.maxRating === undefined || v.minRating <= v.maxRating, {
        message: "Minimum rating cannot exceed maximum rating.", path: ["maxRating"],
    }).refine(v => v.minReleaseYear === undefined || v.maxReleaseYear === undefined || v.minReleaseYear <= v.maxReleaseYear, {
        message: "First release year cannot exceed last release year.", path: ["maxReleaseYear"],
    }).refine(v => !v.addedBefore || !v.addedWithin || v.addedBefore.monthsAgo < v.addedWithin.monthsAgo, {
        message: "The added-before age must be shorter than the added-within period.", path: ["addedWithin"],
    });


const sanitizeMediaRangeFilters = <T extends RangeFilterValues>(filters: T): T => ({
    ...filters,
    ...(filters.minRating !== undefined && filters.maxRating !== undefined && filters.minRating > filters.maxRating && {
        minRating: undefined, maxRating: undefined,
    }),
    ...(filters.minReleaseYear !== undefined && filters.maxReleaseYear !== undefined && filters.minReleaseYear > filters.maxReleaseYear && {
        minReleaseYear: undefined, maxReleaseYear: undefined,
    }),
    ...(filters.addedBefore && filters.addedWithin && filters.addedBefore.monthsAgo >= filters.addedWithin.monthsAgo && {
        addedBefore: undefined, addedWithin: undefined,
    }),
});


const buildCommonMediaFilters = (coerce: boolean) => {
    const bool: z.ZodType<boolean> = coerce ? coercedBooleanFieldSchema : z.boolean();
    const num = <T extends z.ZodType<number>>(schema: T): z.ZodType<number> => (coerce ? strictNumericCoerce(schema) : schema);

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
            message: "Choose either a year or a month range.", path: ["year"],
        }).refine(v => !v.startMonth || !v.endMonth || v.startMonth <= v.endMonth, {
            message: "Start month must be on or before end month.", path: ["endMonth"],
        });

    return {
        search: (coerce ? z.string() : z.string().trim().min(1).max(MEDIA_FILTER_NAME_MAX_LENGTH))
            .describe("Case-insensitive literal substring of the catalog title."),
        status: mediaStatusListSchema
            .describe("Match any selected status; omit for any status."),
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
    const { metadata } = getMediaDefinition(mediaType).filters;
    const matchKeys = ["genres", ...getMultiValueMediaFilterKeys(mediaType)];
    const match = z.strictObject(
        Object.fromEntries(matchKeys.map(key => [key, mediaFilterMatchSchema])),
    ).partial();

    return z.strictObject({
        ...metadata,
        match,
        genres: mediaFilterNamesSchema,
        tags: mediaFilterNamesSchema,
        tagsMatch: mediaFilterMatchSchema,
    }).partial();
};

export const scopedMediaFiltersSchema = z.strictObject(
    Object.fromEntries(ALL_MEDIA_TYPES.map(mediaType => [mediaType, buildScopedMediaEntry(mediaType)])) as Record<MediaType, ReturnType<typeof buildScopedMediaEntry>>,
).partial();


export const mediaBrowseCommonFiltersSchema = z.strictObject({
    ...commonMediaFilters,
    mediaFilters: scopedMediaFiltersSchema,
}).partial();

export const mediaBrowseFiltersBaseSchema = mediaBrowseCommonFiltersSchema.extend({
    page: coercedPageFieldSchema.optional(),
    mediaType: z.enum(MediaType).optional(),
    library: z.enum(["in", "out"]).optional(),
    sorting: z.enum(["default", ...MEDIA_SORT_KEYS]).optional(),
});


export const toSafeBrowseSearch = <
    TShape extends z.ZodRawShape,
    TExtra extends z.ZodRawShape = Record<never, never>,
>(schema: z.ZodObject<TShape>, extra?: TExtra) => {
    const safeFields = Object.fromEntries(
        Object.entries(schema.shape).map(([key, field]) => [key, (field as z.ZodType).catch(undefined)]),
    ) as unknown as { [Key in keyof TShape]: z.ZodCatch<TShape[Key]> };

    return z.object({ ...safeFields, ...extra } as typeof safeFields & TExtra).transform(sanitizeMediaRangeFilters);
};


export const mediaCatalogBrowseFiltersSchema = mediaBrowseFiltersBaseSchema.pick({
    page: true, search: true, library: true, sorting: true,
}).extend({
    sorting: z.enum(["default", ...MEDIA_CATALOG_SORT_KEYS]).optional(),
});

export const mediaCatalogBrowseSearchSchema = toSafeBrowseSearch(
    mediaCatalogBrowseFiltersSchema.extend({ display: mediaDisplayEnumSchema.optional() }),
);


export const getPersonalMetadataKeys = (mediaType: MediaType): Set<string> => {
    const definitionFilters = getMediaDefinition(mediaType).filters;
    return new Set<string>("personalMetadata" in definitionFilters ? definitionFilters.personalMetadata : []);
};


export const stripPersonalScopedFilters = (mediaFilters: ScopedMediaFilters | undefined): ScopedMediaFilters | undefined => {
    if (!mediaFilters) return undefined;

    const cleanedEntries: [string, Record<string, unknown>][] = [];

    for (const [type, entry] of Object.entries(mediaFilters)) {
        if (!entry) continue;

        const personalKeys = getPersonalMetadataKeys(type as MediaType);
        const { tags: _t, tagsMatch: _tm, match, ...rest } = entry as ScopedMediaFilterValues;

        const catalogFields: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(rest)) {
            if (!personalKeys.has(key) && value !== undefined && (!Array.isArray(value) || value.length > 0)) {
                catalogFields[key] = value;
            }
        }

        if (match) {
            const cleanedMatch = Object
                .fromEntries(Object.entries(match)
                    .filter(([field, mode]) => !personalKeys.has(field) && mode && mode !== "any" && field in catalogFields));

            if (Object.keys(cleanedMatch).length > 0) {
                catalogFields.match = cleanedMatch;
            }
        }

        if (Object.keys(catalogFields).length > 0) {
            cleanedEntries.push([type, catalogFields]);
        }
    }

    return cleanedEntries.length > 0 ? Object.fromEntries(cleanedEntries) as ScopedMediaFilters : undefined;
};
