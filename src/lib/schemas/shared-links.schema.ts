import * as z from "zod";
import {sanitizeMediaRangeFilters} from "@/lib/schemas/media-filters.schema";
import {mediaListSearchFiltersSchema} from "@/lib/schemas/media-lists.schema";
import {mediaBrowseFiltersBaseSchema, mediaBrowseSafeSearchShape} from "@/lib/schemas/media-browse.schema";
import {coercedPositiveIntFieldSchema, mediaTypeFieldSchema, positiveIntFieldSchema, sortingFieldSchema} from "@/lib/schemas/common.schema";


export const SHARED_LINK_RESPONSE_HEADERS = {
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow",
    "Cache-Control": "private, no-store",
} as const;


export type SharedLinkTarget = z.infer<typeof sharedLinkTargetSchema>;
export type SharedListSearch = z.infer<typeof sharedListSearchSchema>;
export type SharedLinkTargetKind = SharedLinkTarget["targetKind"];
export type SharedListFilterSearch = z.infer<typeof sharedListFilterSearchSchema>;


const sharedLinkTokenSchema = z.string().trim().regex(/^[A-Za-z0-9_-]{24,64}$/);

export const sharedLinkIdSchema = z.strictObject({ id: positiveIntFieldSchema });

export const sharedLinkTokenParamSchema = z.strictObject({ token: sharedLinkTokenSchema });


export const sharedLinkTargetSchema = z.discriminatedUnion("targetKind", [
    z.strictObject({ targetKind: z.literal("tracking"), mediaType: mediaTypeFieldSchema }),
    z.strictObject({ targetKind: z.literal("dynamic"), dynamicListId: positiveIntFieldSchema }),
    z.strictObject({ targetKind: z.literal("collection"), collectionId: positiveIntFieldSchema }),
]);


export const sharedListSearchSchema = z.object({
    ...mediaBrowseSafeSearchShape,
    sorting: sortingFieldSchema,
    display: z.enum(["grid", "table"]).optional().catch(undefined),
    page: coercedPositiveIntFieldSchema.max(100_000).optional().catch(undefined),
    mediaType: mediaBrowseFiltersBaseSchema.shape.mediaType.catch(undefined),
}).transform(sanitizeMediaRangeFilters);


export const sharedListReadSchema = z.strictObject({
    token: sharedLinkTokenSchema,
    filters: sharedListSearchSchema.optional().default({}),
});


export const sharedListFilterSearchSchema = z.strictObject({
    ...mediaListSearchFiltersSchema.omit({ username: true }).shape,
    token: sharedLinkTokenSchema,
});
