import * as z from "zod";
import {MediaType} from "@/shared/utils/enums";
import {MAX_PAGINATION_PAGE} from "@/shared/utils/constants";
import {CONTINUE_MEDIA_TYPES} from "@/shared/media-definitions/definition.registry";
import {MEDIA_SORT_KEYS, type MediaSortKey} from "@/shared/media-definitions/base/media-sorting";
import {coercedBooleanFieldSchema, coercedPositiveIntFieldSchema, simpleSearchSchema} from "@/shared/schemas/common.schema";
import {mediaBrowseFiltersBaseSchema, safeBrowseSearch, withMediaRangeRefinements} from "@/shared/schemas/media-filters.schema";


export type MediaListArgs = z.infer<typeof mediaListSchema>["args"];
export type UserListViewsSearch = z.infer<typeof listsSearchSchema>;
export type ContinueSearch = Partial<z.infer<typeof continueSearchSchema>>;
export type ProfilePinItem = Pick<z.infer<typeof profilePinSchema>, "kind" | "id">;


export const MAX_PROFILE_PINS = 4;

export const CONTINUE_SORT_KEYS = [
    "modified_newest",
    "modified_oldest",
    "added_newest",
    "added_oldest",
    "title_asc",
    "title_desc",
] as const satisfies readonly MediaSortKey[];


const { mediaType: _m, library: _l, sorting: _s, ...listFilterShape } = mediaBrowseFiltersBaseSchema.shape;

export const mediaListSchema = z.object({
    mediaType: z.enum(MediaType),
    args: withMediaRangeRefinements(z.strictObject({
        ...listFilterShape,
        sorting: z.enum(MEDIA_SORT_KEYS).optional(),
        hideCommon: coercedBooleanFieldSchema.optional(),
        perPage: coercedPositiveIntFieldSchema.max(50).optional(),
    })),
});

export const validateMediaListSearch = safeBrowseSearch(mediaListSchema.shape.args);

export const continueSearchSchema = z.object({
    preview: z.boolean().optional(),
    page: simpleSearchSchema.shape.page,
    search: simpleSearchSchema.shape.search,
    display: z.enum(["grid", "table"]).optional().catch(undefined),
    sorting: z.enum(CONTINUE_SORT_KEYS).optional().catch(undefined),
    progress: z.enum(["all", "active", "ready"]).optional().catch(undefined),
    activeTab: z.union([z.literal("all"), z.enum(CONTINUE_MEDIA_TYPES)]).default("all").catch("all"),
});

export const listsSearchSchema = simpleSearchSchema.extend({
    pinnedOnly: z.boolean().optional(),
    kind: z.enum(["presets", "dynamic", "collections", "pinned"]).optional().catch(undefined),
    dynamicPage: coercedPositiveIntFieldSchema.max(MAX_PAGINATION_PAGE).optional().catch(undefined),
});

export const profilePinSchema = z.strictObject({
    pinned: z.boolean(),
    id: z.number().int().positive(),
    kind: z.enum(["dynamic", "collection"]),
});
