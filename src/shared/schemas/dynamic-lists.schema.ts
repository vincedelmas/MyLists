import * as z from "zod";
import {MediaType} from "@/shared/utils/enums";
import {ALL_MEDIA_TYPES} from "@/shared/media-definitions/definition.registry";
import {MAX_PAGINATION_PAGE, MEDIA_FILTER_NAME_MAX_LENGTH} from "@/shared/utils/constants";
import {coercedBooleanFieldSchema, coercedPositiveIntFieldSchema, strictIdSchema} from "@/shared/schemas/common.schema";
import {
    mediaBrowseFiltersBaseSchema,
    safeBrowseSearch,
    strictCommonMediaFilters,
    withMediaRangeRefinements,
} from "@/shared/schemas/media-filters.schema";


export type DynamicListSpec = z.infer<typeof dynamicListSpecSchema>;
export type DynamicListSearch = ReturnType<typeof validateDynamicListSearch.parse>;
export type DynamicListRuntimeFilters = NonNullable<z.infer<typeof dynamicListDetailsSchema>["filters"]>;


const { page: _p, library: _l, ...runtimeFilterShape } = mediaBrowseFiltersBaseSchema.shape;


export const dynamicListSpecSchema = z.strictObject({
    version: z.literal(2),
    display: z.enum(["grid", "table"]),
    title: z.string().trim().min(1).max(MEDIA_FILTER_NAME_MAX_LENGTH),
    sort: z.strictObject({
        direction: z.enum(["asc", "desc"]),
        field: z.enum(["addedAt", "lastUpdated", "title", "rating", "releaseDate"]),
    }),
    mediaTypes: z.union([
        z.literal("all"),
        z.array(z.enum(MediaType)).min(1).max(ALL_MEDIA_TYPES.length)
            .refine(types => new Set(types).size === types.length, "Choose each media type once."),
    ]),
    filters: withMediaRangeRefinements(z.strictObject({
        ...strictCommonMediaFilters,
        mediaFilters: mediaBrowseFiltersBaseSchema.shape.mediaFilters.unwrap()
            .describe("Games platforms refer to the user's tracked platform."),
    }).partial()),
});

export const dynamicListDetailsSchema = strictIdSchema.extend({
    page: z.number().int().min(1).max(MAX_PAGINATION_PAGE).default(1),
    filters: withMediaRangeRefinements(z.strictObject({
        ...runtimeFilterShape,
        hideCommon: coercedBooleanFieldSchema.optional(),
    })).optional(),
});

export const validateDynamicListSearch = safeBrowseSearch(dynamicListDetailsSchema.shape.filters.unwrap(), {
    page: (raw: unknown): number | undefined => {
        const parsed = coercedPositiveIntFieldSchema.max(MAX_PAGINATION_PAGE).safeParse(raw);
        return parsed.success ? parsed.data : undefined;
    },
});

export const dynamicListUpdateSchema = strictIdSchema.extend({
    spec: dynamicListSpecSchema,
});

export const dynamicListPreviewSchema = z.strictObject({
    page: z.number().int().min(1).max(MAX_PAGINATION_PAGE).default(1),
    spec: dynamicListSpecSchema,
});
