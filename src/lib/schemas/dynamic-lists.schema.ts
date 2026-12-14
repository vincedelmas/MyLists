import * as z from "zod";
import {MediaType} from "@/lib/utils/enums";
import {getMediaDefinition} from "@/lib/media-definitions/definition.registry";
import {mediaListSearchFiltersSchema} from "@/lib/schemas/media-lists.schema";
import {mediaBrowseFiltersBaseSchema, mediaBrowseSafeSearchShape, mediaDisplayFieldSchema} from "@/lib/schemas/media-browse.schema";
import {
    coercedBooleanFieldSchema,
    coercedPositiveIntFieldSchema,
    mediaFilterNamesSchema,
    optionalCoercedBooleanFieldSchema,
    paginationSchema,
} from "@/lib/schemas/common.schema";
import {
    DYNAMIC_LIST_MAX_RELATIVE_MONTHS,
    DYNAMIC_LIST_MIN_RELATIVE_MONTHS,
    MAX_MEDIA_FILTER_VALUES,
    MAX_PAGINATION_PAGE,
    MEDIA_FILTER_NAME_MAX_LENGTH,
} from "@/lib/utils/constants";
import {
    createMediaFiltersSchema,
    createScopedMediaTypeMapSchema,
    mediaFilterMatchSchema,
    mediaRatingFilterSchema,
    mediaReleaseYearValueSchema,
    mediaStatusListSchema,
    sanitizeMediaRangeFilters,
    strictMediaActivityFilterSchema,
    withMediaRangeRefinements,
} from "@/lib/schemas/media-filters.schema";


export type DynamicListSpec = z.infer<typeof dynamicListSpecSchema>;
export type DynamicListTagRule = z.infer<typeof dynamicListTagRuleSchema>;
export type DynamicListRuntimeFilters = z.infer<typeof dynamicListRuntimeFiltersSchema>;


export const dynamicListIdSchema = z.strictObject({ id: z.number().int().positive() });
export const dynamicListIdParamSchema = z.strictObject({ listId: coercedPositiveIntFieldSchema });


const relativeMonthsSchema = z.strictObject({
    monthsAgo: z.number().int().min(DYNAMIC_LIST_MIN_RELATIVE_MONTHS).max(DYNAMIC_LIST_MAX_RELATIVE_MONTHS)
        .describe("Rolling UTC calendar-month cutoff with month ends clamped; unknown dates are excluded."),
});


const tagIdsSchema = z.array(z.number().int().positive()).max(MAX_MEDIA_FILTER_VALUES)
    .refine(ids => new Set(ids).size === ids.length, "Choose each tag once.");


const dynamicListTagRuleSchema = z.strictObject({
    tags: tagIdsSchema.optional(),
    excludeTags: tagIdsSchema.optional(),
    tagsMatch: mediaFilterMatchSchema.optional().describe("any (default) matches any included tag; all requires every included tag."),
});


const createDynamicListMediaFiltersSchema = <Type extends MediaType>(mediaType: Type) => {
    const { metadata } = getMediaDefinition(mediaType).filters;

    return createMediaFiltersSchema({
        ...metadata,
        genres: mediaFilterNamesSchema,
        tagRules: z.array(dynamicListTagRuleSchema).max(2)
            .describe("Independent tag conditions combined with AND; tags and excludeTags contain tag IDs."),
    });
};


export const dynamicListMediaFiltersSchema = createScopedMediaTypeMapSchema(createDynamicListMediaFiltersSchema);


export const dynamicListSpecSchema = z.strictObject({
    version: z.literal(2),
    display: z.enum(["grid", "list"]),
    title: z.string().trim().min(1).max(MEDIA_FILTER_NAME_MAX_LENGTH),
    sort: z.strictObject({
        direction: z.enum(["asc", "desc"]),
        field: z.enum(["addedAt", "lastUpdated", "title", "rating", "releaseDate"]),
    }),
    mediaTypes: z.union([
        z.literal("all"),
        z.array(z.enum(MediaType)).min(1).max(6)
            .refine(types => new Set(types).size === types.length, "Choose each media type once."),
    ]),
    filters: withMediaRangeRefinements(z.strictObject({
        minRating: mediaRatingFilterSchema.optional(),
        maxRating: mediaRatingFilterSchema.optional(),
        favorite: z.boolean().optional(),
        genres: mediaFilterNamesSchema.min(1).optional(),
        activity: strictMediaActivityFilterSchema.optional(),
        updatedBefore: relativeMonthsSchema.optional().describe("Last updated before the cutoff."),
        rated: z.boolean().optional().describe("Whether a user rating is set; zero counts as rated."),
        hasComment: z.boolean().optional().describe("Whether the entry has a nonblank user comment."),
        addedBefore: relativeMonthsSchema.optional().describe("Added before the cutoff, regardless of time spent in the current status."),
        addedWithin: relativeMonthsSchema.optional().describe("Added at or after the cutoff, regardless of time spent in the current status."),
        minReleaseYear: mediaReleaseYearValueSchema.optional().describe("Inclusive lower release-year bound; unknown release dates are excluded."),
        maxReleaseYear: mediaReleaseYearValueSchema.optional().describe("Inclusive upper release-year bound; unknown release dates are excluded."),
        search: z.string().trim().min(1).max(MEDIA_FILTER_NAME_MAX_LENGTH).optional().describe("Case-insensitive literal substring of the catalog title."),
        mediaFilters: dynamicListMediaFiltersSchema.optional().describe("Games platforms refer to the user's tracked platform."),
        statuses: mediaStatusListSchema
            .describe("Match any selected status; omit for any status, or use an empty array to match none.").optional(),
    })).refine(filters => !filters.addedBefore || !filters.addedWithin || filters.addedBefore.monthsAgo < filters.addedWithin.monthsAgo, {
        message: "The added-before age must be shorter than the added-within period.", path: ["addedWithin"],
    }),
});


const dynamicListPageSchema = z.strictObject({
    page: z.number().int().min(1).max(MAX_PAGINATION_PAGE).optional().default(1),
});


const dynamicListRuntimeFiltersBaseSchema = mediaBrowseFiltersBaseSchema.omit({ page: true, library: true }).extend({
    hideCommon: coercedBooleanFieldSchema.optional(),
});


const dynamicListRuntimeFiltersSchema = withMediaRangeRefinements(dynamicListRuntimeFiltersBaseSchema);


export const dynamicListSearchSchema = z.object(dynamicListRuntimeFiltersBaseSchema.shape).extend({
    ...mediaBrowseSafeSearchShape,
    display: mediaDisplayFieldSchema,
    hideCommon: optionalCoercedBooleanFieldSchema,
    sorting: dynamicListRuntimeFiltersBaseSchema.shape.sorting.catch(undefined),
    mediaType: dynamicListRuntimeFiltersBaseSchema.shape.mediaType.catch(undefined),
    page: paginationSchema.shape.page,
}).transform(sanitizeMediaRangeFilters);


export const dynamicListDetailsSchema = dynamicListIdSchema.extend(dynamicListPageSchema.shape).extend({
    filters: dynamicListRuntimeFiltersSchema.optional(),
});


export const dynamicListFilterSearchSchema = z.strictObject({
    ...dynamicListIdSchema.shape,
    ...mediaListSearchFiltersSchema.omit({ username: true }).shape,
});


export const dynamicListUpdateSchema = dynamicListIdSchema.extend({ spec: dynamicListSpecSchema });


export const dynamicListPreviewSchema = dynamicListPageSchema.extend({ spec: dynamicListSpecSchema });
