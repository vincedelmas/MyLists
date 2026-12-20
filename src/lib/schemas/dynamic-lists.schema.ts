import * as z from "zod";
import {MediaType} from "@/lib/utils/enums";
import {mediaListSearchFiltersSchema} from "@/lib/schemas/media-lists.schema";
import {MAX_PAGINATION_PAGE, MEDIA_FILTER_NAME_MAX_LENGTH} from "@/lib/utils/constants";
import {
    coercedBooleanFieldSchema,
    coercedPageFieldSchema,
    coercedPositiveIntFieldSchema,
} from "@/lib/schemas/common.schema";
import {
    scopedMediaFiltersSchema,
    strictCommonMediaFilters,
    withMediaRangeRefinements,
} from "@/lib/schemas/media-filters.schema";
import {
    mediaBrowseFiltersBaseSchema,
    mediaDisplayEnumSchema,
    toSafeBrowseSearch,
} from "@/lib/schemas/media-browse.schema";


export type DynamicListSpec = z.infer<typeof dynamicListSpecSchema>;
export type DynamicListRuntimeFilters = z.infer<typeof dynamicListRuntimeFiltersSchema>;


export const dynamicListIdSchema = z.strictObject({ id: z.number().int().positive() });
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
        z.array(z.enum(MediaType)).min(1).max(6)
            .refine(types => new Set(types).size === types.length, "Choose each media type once."),
    ]),
    filters: withMediaRangeRefinements(z.strictObject({
        ...strictCommonMediaFilters,
        mediaFilters: scopedMediaFiltersSchema.describe("Games platforms refer to the user's tracked platform."),
    }).partial()),
});


const dynamicListPageSchema = z.strictObject({
    page: z.number().int().min(1).max(MAX_PAGINATION_PAGE).optional().default(1),
});


const dynamicListRuntimeFiltersBaseSchema = mediaBrowseFiltersBaseSchema.omit({ page: true, library: true }).extend({
    hideCommon: coercedBooleanFieldSchema.optional(),
});

const dynamicListRuntimeFiltersSchema = withMediaRangeRefinements(dynamicListRuntimeFiltersBaseSchema);


export const dynamicListSearchSchema = toSafeBrowseSearch(
    dynamicListRuntimeFiltersBaseSchema.extend({
        page: coercedPageFieldSchema.optional(),
        display: mediaDisplayEnumSchema.optional(),
    }),
);


export const dynamicListDetailsSchema = dynamicListIdSchema.extend(dynamicListPageSchema.shape).extend({
    filters: dynamicListRuntimeFiltersSchema.optional(),
});


export const dynamicListFilterSearchSchema = z.strictObject({
    ...dynamicListIdSchema.shape,
    ...mediaListSearchFiltersSchema.omit({ username: true }).shape,
});


export const dynamicListUpdateSchema = dynamicListIdSchema.extend({ spec: dynamicListSpecSchema });


export const dynamicListPreviewSchema = dynamicListPageSchema.extend({ spec: dynamicListSpecSchema });
