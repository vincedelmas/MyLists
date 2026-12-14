import * as z from "zod";
import {MediaType, Status} from "@/lib/utils/enums";
import {MAX_ACTIVITY_YEAR, MEDIA_RATING_MAX, MEDIA_RATING_MIN, MIN_ACTIVITY_YEAR} from "@/lib/utils/constants";
import {coercedBooleanFieldSchema, mediaFilterNamesSchema} from "@/lib/schemas/common.schema";
import {
    ALL_MEDIA_TYPES,
    getMediaDefinition,
    getMultiValueMediaFilterKeys,
    type MediaMetadataFilterKey,
    type MediaMetadataFilters,
} from "@/lib/media-definitions/definition.registry";


type MediaFilterSchema = z.core.SomeType & { optional(): z.core.SomeType };
type RangeFilterValues = { minRating?: number; maxRating?: number; minReleaseYear?: number; maxReleaseYear?: number };


export type MediaFilterMatch = z.infer<typeof mediaFilterMatchSchema>;
export type MediaActivityFilter = z.infer<typeof mediaActivityFilterSchema>;
export type MediaCommonFilterKey = keyof typeof commonMediaFilters;
export type MediaCommonFilters = { [Key in MediaCommonFilterKey]?: z.infer<(typeof commonMediaFilters)[Key]> };
export type ScopedMediaFilters = z.infer<typeof scopedMediaFiltersSchema>;
export type ScopedMediaFieldKey = "genres" | MediaMetadataFilterKey;
export type ScopedMediaMatchMap = Partial<Record<ScopedMediaFieldKey, MediaFilterMatch>>;
export type ScopedMediaArrayFilterKey = "tags" | "genres" | MediaMetadataFilterKey;

export type ScopedMediaFilterValues = MediaMetadataFilters & {
    tags?: string[];
    genres?: string[];
    tagsMatch?: MediaFilterMatch;
    match?: ScopedMediaMatchMap;
};


const RATING_RANGE_ERROR = `Enter a rating between ${MEDIA_RATING_MIN} and ${MEDIA_RATING_MAX}.`;
const RELEASE_YEAR_ERROR = "Enter a valid year (1–9999).";


const strictNumericCoerce = <T extends z.ZodType>(schema: T) => z.preprocess(value => {
    if (typeof value === "string") {
        const trimmed = value.trim();
        if (trimmed === "") return Number.NaN;
        const parsed = Number(trimmed);
        return Number.isFinite(parsed) ? parsed : Number.NaN;
    }
    return value;
}, schema);


export const mediaRatingFilterSchema = z.number({ error: RATING_RANGE_ERROR })
    .min(MEDIA_RATING_MIN, RATING_RANGE_ERROR)
    .max(MEDIA_RATING_MAX, RATING_RANGE_ERROR);


export const mediaReleaseYearValueSchema = z.number({ error: RELEASE_YEAR_ERROR })
    .int(RELEASE_YEAR_ERROR)
    .min(1, RELEASE_YEAR_ERROR)
    .max(9999, RELEASE_YEAR_ERROR);


const mediaReleaseYearSchema = strictNumericCoerce(mediaReleaseYearValueSchema);


export const withMediaRangeRefinements = <TSchema extends z.ZodType<RangeFilterValues>>(schema: TSchema) => schema
    .refine(v => v.minRating === undefined || v.maxRating === undefined || v.minRating <= v.maxRating, {
        message: "Minimum rating cannot exceed maximum rating.", path: ["maxRating"],
    }).refine(v => v.minReleaseYear === undefined || v.maxReleaseYear === undefined || v.minReleaseYear <= v.maxReleaseYear, {
        message: "First release year cannot exceed last release year.", path: ["maxReleaseYear"],
    });


export const mediaRangeFilterSchema = withMediaRangeRefinements(z.strictObject({
    minRating: mediaRatingFilterSchema.optional(),
    maxRating: mediaRatingFilterSchema.optional(),
    minReleaseYear: mediaReleaseYearValueSchema.optional(),
    maxReleaseYear: mediaReleaseYearValueSchema.optional(),
}));


export const sanitizeMediaRangeFilters = <T extends RangeFilterValues>(filters: T): T => ({
    ...filters,
    ...(filters.minRating !== undefined && filters.maxRating !== undefined && filters.minRating > filters.maxRating && {
        minRating: undefined, maxRating: undefined,
    }),
    ...(filters.minReleaseYear !== undefined && filters.maxReleaseYear !== undefined && filters.minReleaseYear > filters.maxReleaseYear && {
        minReleaseYear: undefined, maxReleaseYear: undefined,
    }),
});


export const mediaStatusListSchema = z.array(z.enum(Status))
    .max(Object.keys(Status).length)
    .refine(statuses => new Set(statuses).size === statuses.length, "Choose each status once.");


const activityMonthSchema = z.string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use YYYY-MM format.")
    .refine(
        value => Number(value.slice(0, 4)) >= MIN_ACTIVITY_YEAR,
        `Use a month from ${MIN_ACTIVITY_YEAR} onward.`,
    );


const activityYearValueSchema = z.number().int().min(MIN_ACTIVITY_YEAR).max(MAX_ACTIVITY_YEAR);


const createMediaActivityFilterSchema = <TYear extends z.ZodType<number>>(yearSchema: TYear) => z.strictObject({
    endMonth: activityMonthSchema.optional().describe("Inclusive upper YYYY-MM activity month bound."),
    startMonth: activityMonthSchema.optional().describe("Inclusive lower YYYY-MM activity month bound."),
    year: yearSchema.optional().describe("Inclusive calendar year based on recorded non-hidden activity."),
})
    .refine(v => v.year === undefined || (v.startMonth === undefined && v.endMonth === undefined), {
        message: "Choose either a year or a month range.", path: ["year"],
    }).refine(v => !v.startMonth || !v.endMonth || v.startMonth <= v.endMonth, {
        message: "Start month must be on or before end month.", path: ["endMonth"],
    });


export const mediaFilterMatchSchema = z.enum(["any", "all"]);

export const mediaActivityFilterSchema = createMediaActivityFilterSchema(strictNumericCoerce(activityYearValueSchema));

export const strictMediaActivityFilterSchema = createMediaActivityFilterSchema(activityYearValueSchema);


export const commonMediaFilters = {
    search: z.string(),
    status: mediaStatusListSchema,
    comment: coercedBooleanFieldSchema,
    favorite: coercedBooleanFieldSchema,
    activity: mediaActivityFilterSchema,
    minReleaseYear: mediaReleaseYearSchema,
    maxReleaseYear: mediaReleaseYearSchema,
    minRating: strictNumericCoerce(mediaRatingFilterSchema),
    maxRating: strictNumericCoerce(mediaRatingFilterSchema),
};


export const PERSONAL_COMMON_FILTER_KEYS = [
    "status", "favorite", "comment", "minRating", "maxRating", "activity",
] as const satisfies readonly MediaCommonFilterKey[];


export const createMediaFiltersSchema = <const TSchemas extends Readonly<Record<string, MediaFilterSchema>>>(schemas: TSchemas) => {
    const shape = Object.fromEntries(
        Object.entries(schemas).map(([key, schema]) => [key, schema.optional()]),
    ) as unknown as {
        [Key in keyof TSchemas]: z.ZodOptional<TSchemas[Key]>;
    };

    return z.strictObject(shape);
};


export const createScopedMediaTypeMapSchema = <const TSchema extends z.ZodType>(build: (mediaType: MediaType) => TSchema) => {
    const shape = Object.fromEntries(
        ALL_MEDIA_TYPES.map(mediaType => [mediaType, build(mediaType).optional()]),
    ) as Record<MediaType, z.ZodOptional<TSchema>>;

    return z.strictObject(shape);
};


const createScopedMediaFiltersSchema = <Type extends MediaType>(mediaType: Type) => {
    const { metadata } = getMediaDefinition(mediaType).filters;
    const matchKeys: ScopedMediaFieldKey[] = ["genres", ...getMultiValueMediaFilterKeys(mediaType)];
    const matchSchema = z.strictObject(Object.fromEntries(matchKeys.map(key => [key, mediaFilterMatchSchema.optional()])));

    return createMediaFiltersSchema({
        ...metadata,
        match: matchSchema,
        tags: mediaFilterNamesSchema,
        genres: mediaFilterNamesSchema,
        tagsMatch: mediaFilterMatchSchema,
    });
};


export const scopedMediaFiltersSchema = createScopedMediaTypeMapSchema(createScopedMediaFiltersSchema);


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
