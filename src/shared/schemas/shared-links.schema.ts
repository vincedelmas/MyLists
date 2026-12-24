import * as z from "zod";
import {MediaType} from "@/shared/utils/enums";
import {SHARED_LINK_TOKEN_REGEX} from "@/shared/schemas/common.schema";
import {
    mediaBrowseFiltersBaseSchema,
    type MediaFilterAutocomplete,
    safeBrowseSearch,
    withMediaRangeRefinements,
} from "@/shared/schemas/media-filters.schema";


export const SHARED_LINK_RESPONSE_HEADERS = {
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow",
    "Cache-Control": "private, no-store",
} as const;


export type SharedLinkTarget = z.infer<typeof sharedLinkTargetSchema>;
export type SharedLinkTargetKind = SharedLinkTarget["targetKind"];
export type SharedListSearch = ReturnType<typeof validateSharedListSearch.parse>;
export type SharedListFilterSearch = MediaFilterAutocomplete & { token: string };


const { library: _l, ...sharedFilterShape } = mediaBrowseFiltersBaseSchema.shape;

export const parseSharedLinkTokenParam = {
    parse: (params: Record<string, string>) => {
        const token = params.token?.trim();
        return token && SHARED_LINK_TOKEN_REGEX.test(token) ? { token } : false as const;
    },
};

export const sharedLinkTargetSchema = z.discriminatedUnion("targetKind", [
    z.strictObject({ targetKind: z.literal("tracking"), mediaType: z.enum(MediaType) }),
    z.strictObject({ targetKind: z.literal("dynamic"), dynamicListId: z.number().int().positive() }),
    z.strictObject({ targetKind: z.literal("collection"), collectionId: z.number().int().positive() }),
]);

export const sharedListReadSchema = z.strictObject({
    token: z.string().trim().regex(SHARED_LINK_TOKEN_REGEX),
    filters: withMediaRangeRefinements(z.strictObject(sharedFilterShape)).default({}),
});

export const validateSharedListSearch = safeBrowseSearch(sharedListReadSchema.shape.filters.unwrap());
