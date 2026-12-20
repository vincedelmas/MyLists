import * as z from "zod";
import {ALL_MEDIA_TYPES} from "@/lib/media-definitions/definition.registry";
import {MAX_PAGINATION_PAGE, MEDIA_FILTER_NAME_MAX_LENGTH} from "@/lib/utils/constants";
import {
    coercedBooleanFieldSchema,
    coercedPageFieldSchema,
    coercedPositiveIntFieldSchema,
    mediaTypeFieldSchema,
    strictIdSchema,
} from "@/lib/schemas/common.schema";
import {
    mediaBrowseFiltersBaseSchema,
    mediaDisplayEnumSchema,
    mediaFilterAutocompleteSchema,
    scopedMediaFiltersSchema,
    strictCommonMediaFilters,
    toSafeBrowseSearch,
    withMediaRangeRefinements,
} from "@/lib/schemas/media-filters.schema";


export type DynamicListSpec = z.infer<typeof dynamicListSpecSchema>;
export type DynamicListRuntimeFilters = z.infer<typeof dynamicListRuntimeFiltersSchema>;


export const dynamicListIdParamSchema = z.strictObject({ listId: coercedPositiveIntFieldSchema });


export const dynamicListSpecSchema = z.strictObject({
    version: z.literal(2),
    display: mediaDisplayEnumSchema,
    title: z.string().trim().min(1).max(MEDIA_FILTER_NAME_MAX_LENGTH),
    sort: z.strictObject({
        direction: z.enum(["asc", "desc"]),
        field: z.enum(["addedAt", "lastUpdated", "title", "rating", "releaseDate"]),
    }),
    mediaTypes: z.union([
        z.literal("all"),
        z.array(mediaTypeFieldSchema).min(1).max(ALL_MEDIA_TYPES.length)
            .refine(types => new Set(types).size === types.length, "Choose each media type once."),
    ]),
    filters: withMediaRangeRefinements(z.strictObject({
        ...strictCommonMediaFilters,
        mediaFilters: scopedMediaFiltersSchema.describe("Games platforms refer to the user's tracked platform."),
    }).partial()),
});


const dynamicListPageSchema = z.strictObject({
    page: z.number().int().min(1).max(MAX_PAGINATION_PAGE).default(1),
});


const dynamicListRuntimeFiltersBaseSchema = mediaBrowseFiltersBaseSchema.omit({ page: true, library: true }).extend({
    hideCommon: coercedBooleanFieldSchema.optional(),
});

const dynamicListRuntimeFiltersSchema = withMediaRangeRefinements(dynamicListRuntimeFiltersBaseSchema);


export const dynamicListSearchSchema = toSafeBrowseSearch(
    dynamicListRuntimeFiltersBaseSchema.extend({
        page: coercedPageFieldSchema.optional(),
    }),
);


export const dynamicListDetailsSchema = strictIdSchema.extend({
    ...dynamicListPageSchema.shape,
    filters: dynamicListRuntimeFiltersSchema.optional(),
});


export const dynamicListFilterSearchSchema = strictIdSchema.extend(mediaFilterAutocompleteSchema.shape);


export const dynamicListUpdateSchema = strictIdSchema.extend({ spec: dynamicListSpecSchema });


export const dynamicListPreviewSchema = dynamicListPageSchema.extend({ spec: dynamicListSpecSchema });
