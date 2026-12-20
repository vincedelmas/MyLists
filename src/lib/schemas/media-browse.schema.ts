import * as z from "zod";
import {MediaType} from "@/lib/utils/enums";
import {coercedPageFieldSchema} from "@/lib/schemas/common.schema";
import {MEDIA_CATALOG_SORT_KEYS, MEDIA_SORT_KEYS} from "@/lib/media-definitions/base/media-sorting";
import {
    commonMediaFilters,
    sanitizeMediaRangeFilters,
    scopedMediaFiltersSchema,
} from "@/lib/schemas/media-filters.schema";


export type MediaBrowseFilters = z.infer<typeof mediaBrowseFiltersBaseSchema>;
export type MediaCatalogBrowseFilters = z.infer<typeof mediaCatalogBrowseFiltersSchema>;


export const mediaDisplayEnumSchema = z.enum(["grid", "table"]);
export const mediaDisplayFieldSchema = mediaDisplayEnumSchema.optional().catch(undefined);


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
