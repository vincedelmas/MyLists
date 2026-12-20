import * as z from "zod";
import {mediaListSearchFiltersSchema} from "@/lib/schemas/media-lists.schema";
import {mediaTypeFieldSchema, positiveIntFieldSchema} from "@/lib/schemas/common.schema";
import {mediaBrowseFiltersBaseSchema, mediaDisplayEnumSchema, toSafeBrowseSearch} from "@/lib/schemas/media-filters.schema";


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


export const sharedListSearchSchema = toSafeBrowseSearch(
    mediaBrowseFiltersBaseSchema.omit({ library: true }).extend({ display: mediaDisplayEnumSchema.optional() }),
);


export const sharedListReadSchema = z.strictObject({
    token: sharedLinkTokenSchema,
    filters: sharedListSearchSchema.optional().default({}),
});


export const sharedListFilterSearchSchema = z.strictObject({
    ...mediaListSearchFiltersSchema.omit({ username: true }).shape,
    token: sharedLinkTokenSchema,
});
