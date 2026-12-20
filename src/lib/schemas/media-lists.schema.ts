import * as z from "zod";
import {collectionsBrowseFiltersSchema} from "@/lib/schemas/collections.schema";
import {MEDIA_SORT_KEYS, type MediaSortKey} from "@/lib/media-definitions/base/media-sorting";
import {
    mediaBrowseCommonFiltersSchema,
    mediaDisplayFieldSchema,
    mediaFilterAutocompleteSchema,
    toSafeBrowseSearch,
    withMediaRangeRefinements,
} from "@/lib/schemas/media-filters.schema";
import {
    coercedBooleanFieldSchema,
    coercedPageFieldSchema,
    coercedPositiveIntFieldSchema,
    mediaTabSearchSchema,
    mediaTypeFieldSchema,
    optionalTrimmedSearchFieldSchema,
    paginationSchema,
    positiveIntFieldSchema,
    usernameFieldSchema,
} from "@/lib/schemas/common.schema";


export type MediaListArgs = z.infer<typeof mediaListArgsSchema>;
export type ContinueSearch = Partial<z.infer<typeof continueSearchSchema>>;
export type UserListViewsSearch = z.infer<typeof userListViewsSearchSchema>;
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


export const mediaListArgsBaseSchema = mediaBrowseCommonFiltersSchema.extend({
    page: coercedPageFieldSchema.optional(),
    perPage: coercedPositiveIntFieldSchema.max(50).optional(),
    sorting: z.enum(MEDIA_SORT_KEYS).optional(),
    hideCommon: coercedBooleanFieldSchema.optional(),
});

const mediaListArgsSchema = withMediaRangeRefinements(mediaListArgsBaseSchema);


export const mediaListSearchSchema = toSafeBrowseSearch(mediaListArgsBaseSchema);

export const mediaListSchema = z.strictObject({
    args: mediaListArgsSchema,
    username: usernameFieldSchema,
    mediaType: mediaTypeFieldSchema,
});

export const mediaListSearchFiltersSchema = mediaFilterAutocompleteSchema.extend({
    username: usernameFieldSchema,
});

export const continueSearchSchema = mediaTabSearchSchema.extend({
    display: mediaDisplayFieldSchema,
    page: paginationSchema.shape.page,
    search: optionalTrimmedSearchFieldSchema,
    sorting: z.enum(CONTINUE_SORT_KEYS).optional().catch(undefined),
    progress: z.enum(["all", "active", "ready"]).optional().catch(undefined),
});

export const continueRequestSchema = continueSearchSchema.omit({ display: true }).extend({
    username: usernameFieldSchema,
    preview: z.boolean().optional(),
});

export const listsSearchSchema = collectionsBrowseFiltersSchema.extend({
    kind: z.enum(["presets", "dynamic", "collections", "pinned"]).optional().catch(undefined),
    dynamicPage: coercedPageFieldSchema.optional().catch(undefined),
});

export const userListViewsSearchSchema = listsSearchSchema.pick({
    search: true,
    mediaType: true,
    dynamicPage: true,
}).extend({
    username: usernameFieldSchema,
    pinnedOnly: z.boolean().optional(),
});

export const profilePinSchema = z.strictObject({
    kind: z.enum(["dynamic", "collection"]),
    id: positiveIntFieldSchema,
    pinned: z.boolean(),
});
