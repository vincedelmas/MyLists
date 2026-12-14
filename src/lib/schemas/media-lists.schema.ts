import * as z from "zod";
import {MEDIA_FILTER_NAME_MAX_LENGTH} from "@/lib/utils/constants";
import {MEDIA_SORT_KEYS} from "@/lib/media-definitions/base/media-sorting";
import {SEARCHABLE_MEDIA_METADATA_KEYS} from "@/lib/media-definitions/definition.registry";
import {sanitizeMediaRangeFilters, withMediaRangeRefinements} from "@/lib/schemas/media-filters.schema";
import {mediaBrowseCommonFiltersShape, mediaBrowseSafeSearchShape, mediaDisplayFieldSchema} from "@/lib/schemas/media-browse.schema";
import {
    coercedBooleanFieldSchema,
    coercedPageFieldSchema,
    coercedPositiveIntFieldSchema,
    mediaTypeFieldSchema,
    optionalCoercedBooleanFieldSchema,
    paginationSchema,
    usernameFieldSchema,
} from "@/lib/schemas/common.schema";


export type MediaListArgs = z.infer<typeof mediaListArgsSchema>;


const searchableMediaMetadataFieldSchema = z.enum(SEARCHABLE_MEDIA_METADATA_KEYS);


const mediaListArgsBaseSchema = z.strictObject({
    page: coercedPageFieldSchema.optional(),
    perPage: coercedPositiveIntFieldSchema.max(50).optional(),
    ...mediaBrowseCommonFiltersShape,
    sorting: z.enum(MEDIA_SORT_KEYS).optional(),
    hideCommon: coercedBooleanFieldSchema.optional(),
});


const mediaListArgsSchema = withMediaRangeRefinements(mediaListArgsBaseSchema);


export const mediaListSearchSchema = z.object(mediaListArgsBaseSchema.shape).extend({
    ...paginationSchema.shape,
    ...mediaBrowseSafeSearchShape,
    sorting: mediaListArgsBaseSchema.shape.sorting.catch(undefined),
    hideCommon: optionalCoercedBooleanFieldSchema,
    display: mediaDisplayFieldSchema,
}).transform(sanitizeMediaRangeFilters);


export const mediaListSchema = z.strictObject({
    args: mediaListArgsSchema,
    username: usernameFieldSchema,
    mediaType: mediaTypeFieldSchema,
});


export const mediaListFiltersSchema = z.strictObject({
    username: usernameFieldSchema,
    mediaType: mediaTypeFieldSchema,
});


export const mediaListSearchFiltersSchema = z.strictObject({
    username: usernameFieldSchema,
    mediaType: mediaTypeFieldSchema,
    field: searchableMediaMetadataFieldSchema,
    query: z.string().trim().min(2).max(MEDIA_FILTER_NAME_MAX_LENGTH),
});
