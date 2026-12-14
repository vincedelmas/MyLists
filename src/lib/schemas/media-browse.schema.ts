import * as z from "zod";
import {MediaType} from "@/lib/utils/enums";
import {MEDIA_CATALOG_SORT_KEYS, MEDIA_SORT_KEYS} from "@/lib/media-definitions/base/media-sorting";
import {coercedPageFieldSchema, optionalSearchFieldSchema, paginationSchema} from "@/lib/schemas/common.schema";
import {
    commonMediaFilters,
    createMediaFiltersSchema,
    scopedMediaFiltersSchema,
} from "@/lib/schemas/media-filters.schema";


export type MediaBrowseFilters = z.infer<typeof mediaBrowseFiltersBaseSchema>;
export type MediaCatalogBrowseFilters = z.infer<typeof mediaCatalogBrowseFiltersSchema>;


export const mediaDisplayEnumSchema = z.enum(["grid", "table"]);
export const mediaDisplayFieldSchema = mediaDisplayEnumSchema.optional().catch(undefined);


export const mediaBrowseCommonFiltersShape = {
    ...createMediaFiltersSchema(commonMediaFilters).shape,
    mediaFilters: scopedMediaFiltersSchema.optional(),
};


export const mediaBrowseSafeSearchShape = {
    search: optionalSearchFieldSchema,
    status: commonMediaFilters.status.optional().catch(undefined),
    comment: commonMediaFilters.comment.transform((v): boolean | undefined => (v ? true : undefined)).optional().catch(undefined),
    favorite: commonMediaFilters.favorite.transform((v): boolean | undefined => (v ? true : undefined)).optional().catch(undefined),
    activity: commonMediaFilters.activity.optional().catch(undefined),
    minRating: commonMediaFilters.minRating.optional().catch(undefined),
    maxRating: commonMediaFilters.maxRating.optional().catch(undefined),
    minReleaseYear: commonMediaFilters.minReleaseYear.optional().catch(undefined),
    maxReleaseYear: commonMediaFilters.maxReleaseYear.optional().catch(undefined),
    mediaFilters: scopedMediaFiltersSchema.optional().catch(undefined),
};


export const mediaBrowseFiltersBaseSchema = z.strictObject({
    page: coercedPageFieldSchema.optional(),
    ...mediaBrowseCommonFiltersShape,
    mediaType: z.enum(MediaType).optional(),
    library: z.enum(["in", "out"]).optional(),
    sorting: z.enum(["default", ...MEDIA_SORT_KEYS]).optional(),
});


export const mediaCatalogBrowseFiltersSchema = mediaBrowseFiltersBaseSchema.pick({
    page: true, search: true, library: true, sorting: true,
}).extend({
    sorting: z.enum(["default", ...MEDIA_CATALOG_SORT_KEYS]).optional(),
});


export const mediaCatalogBrowseSearchSchema = z.object(mediaCatalogBrowseFiltersSchema.shape).extend({
    display: mediaDisplayFieldSchema,
    page: paginationSchema.shape.page,
    search: optionalSearchFieldSchema,
    library: mediaCatalogBrowseFiltersSchema.shape.library.catch(undefined),
    sorting: mediaCatalogBrowseFiltersSchema.shape.sorting.catch(undefined),
});
