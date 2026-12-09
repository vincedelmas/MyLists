import * as z from "zod";
import {PrivacyType} from "@/lib/utils/enums";
import {MEDIA_FILTER_NAME_MAX_LENGTH} from "@/lib/utils/constants";
import {mediaListSearchFiltersSchema} from "@/lib/schemas/media-lists.schema";
import {sanitizeMediaRangeFilters, withMediaRangeRefinements} from "@/lib/schemas/media-filters.schema";
import {mediaBrowseFiltersBaseSchema, mediaBrowseSafeSearchShape} from "@/lib/schemas/media-browse.schema";
import {
    coercedPositiveIntFieldSchema,
    mediaTypeFieldSchema,
    mediaTypeMediaIdSchema,
    optionalSearchFieldSchema,
    paginationSchema,
    positiveIntFieldSchema,
    usernameFieldSchema,
} from "@/lib/schemas/common.schema";


export type CreateCollection = z.infer<typeof createCollectionSchema>;
export type CommunitySearch = z.infer<typeof collectionsBrowseFiltersSchema>;
export type UserCollectionsSearch = z.infer<typeof userCollectionsSearchSchema>;
export type CollectionFilterSearch = z.infer<typeof collectionFilterSearchSchema>;


const collectionItemSchema = z.object({
    mediaId: positiveIntFieldSchema,
    mediaType: mediaTypeFieldSchema,
    mediaName: z.string().optional(),
    mediaCover: z.string().optional(),
    annotation: z.string().trim().max(500).optional().nullable(),
});

export const createCollectionSchema = z.object({
    ordered: z.boolean(),
    privacy: z.enum(PrivacyType),
    items: z.array(collectionItemSchema).min(1, "Collection must contain at least 1 item."),
    description: z.string().trim().max(400, "Description cannot exceed 400 characters").optional().nullable(),
    title: z.string().trim()
        .min(3, "Title must be at least 3 characters long")
        .max(MEDIA_FILTER_NAME_MAX_LENGTH, `Title is too long (max ${MEDIA_FILTER_NAME_MAX_LENGTH} characters)`),
});

export const updateCollectionSchema = createCollectionSchema.extend({
    collectionId: coercedPositiveIntFieldSchema,
});

export const collectionIdSchema = z.object({
    collectionId: coercedPositiveIntFieldSchema,
});

export const collectionDetailsReadSchema = withMediaRangeRefinements(mediaBrowseFiltersBaseSchema.extend({
    collectionId: coercedPositiveIntFieldSchema,
}));

export const collectionFilterOptionsSchema = z.strictObject({
    collectionId: coercedPositiveIntFieldSchema,
    library: mediaBrowseFiltersBaseSchema.shape.library,
});

export const collectionFilterSearchSchema = z.strictObject({
    ...mediaListSearchFiltersSchema.omit({ username: true }).shape,
    ...collectionIdSchema.shape,
    library: mediaBrowseFiltersBaseSchema.shape.library,
});

export const collectionsBrowseFiltersSchema = paginationSchema.extend({
    search: optionalSearchFieldSchema,
    mediaType: mediaTypeFieldSchema.optional().catch(undefined),
});

export const userCollectionsSearchSchema = collectionsBrowseFiltersSchema.extend({
    username: usernameFieldSchema,
    pinnedOnly: z.boolean().optional(),
});

const collectionBrowseSearchBaseSchema = z.object(mediaBrowseFiltersBaseSchema.shape).extend({
    ...mediaBrowseSafeSearchShape,
    page: paginationSchema.shape.page,
    display: z.enum(["grid", "table"]).optional().catch(undefined),
    library: mediaBrowseFiltersBaseSchema.shape.library.catch(undefined),
    sorting: mediaBrowseFiltersBaseSchema.shape.sorting.catch(undefined),
    mediaType: mediaBrowseFiltersBaseSchema.shape.mediaType.catch(undefined),
    fromCommunity: collectionsBrowseFiltersSchema.optional().catch(undefined),
});

export const collectionBrowseSearchSchema = collectionBrowseSearchBaseSchema.transform(sanitizeMediaRangeFilters);

export const collectionNavigationSchema = collectionBrowseSearchBaseSchema.pick({ fromCommunity: true });

export const collectionMediaItemActionSchema = mediaTypeMediaIdSchema.extend({
    collectionId: coercedPositiveIntFieldSchema,
});
