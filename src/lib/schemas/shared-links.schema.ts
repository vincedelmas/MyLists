import * as z from "zod";
import {MEDIA_FILTER_NAME_MAX_LENGTH} from "@/lib/utils/constants";
import {sanitizeMediaRangeFilters} from "@/lib/schemas/media-filters.schema";
import {mediaListSearchFiltersSchema} from "@/lib/schemas/media-lists.schema";
import {mediaTypeFieldSchema, paginationSchema, positiveIntFieldSchema, sortingFieldSchema} from "@/lib/schemas/common.schema";
import {mediaBrowseCommonFiltersShape, mediaBrowseFiltersBaseSchema, mediaBrowseSafeSearchShape} from "@/lib/schemas/media-browse.schema";


const SHARED_LINK_TARGET_KINDS = ["tracking", "dynamic", "collection"] as const;


export type SharedLinkTarget = z.infer<typeof sharedLinkTargetSchema>;
export type SharedListSearch = z.infer<typeof sharedListSearchSchema>;
export type SharedLinkTargetKind = (typeof SHARED_LINK_TARGET_KINDS)[number];
export type SharedListFilterSearch = z.infer<typeof sharedListFilterSearchSchema>;


const sharedLinkTokenSchema = z.string().trim().regex(/^[A-Za-z0-9_-]{24,64}$/);


export const sharedLinkTokenParamSchema = z.strictObject({
    token: sharedLinkTokenSchema,
});


export const sharedLinkIdSchema = z.strictObject({
    id: positiveIntFieldSchema,
});


export const sharedLinkTargetSchema = z.discriminatedUnion("targetKind", [
    z.strictObject({ targetKind: z.literal("tracking"), mediaType: mediaTypeFieldSchema }),
    z.strictObject({ targetKind: z.literal("dynamic"), dynamicListId: positiveIntFieldSchema }),
    z.strictObject({ targetKind: z.literal("collection"), collectionId: positiveIntFieldSchema }),
]);


export const sharedListSearchSchema = z.object({
    ...mediaBrowseCommonFiltersShape,
    ...mediaBrowseSafeSearchShape,
    sorting: sortingFieldSchema,
    page: paginationSchema.shape.page,
    display: z.enum(["grid", "table"]).optional().catch(undefined),
    mediaType: mediaBrowseFiltersBaseSchema.shape.mediaType.catch(undefined),
}).transform(sanitizeMediaRangeFilters);


export const sharedListReadSchema = z.strictObject({
    token: sharedLinkTokenSchema,
    filters: sharedListSearchSchema.optional().default({}),
});


export const sharedListFilterSearchSchema = z.strictObject({
    ...mediaListSearchFiltersSchema.omit({ username: true }).shape,
    token: sharedLinkTokenSchema,
    query: z.string().trim().min(2).max(MEDIA_FILTER_NAME_MAX_LENGTH),
});
