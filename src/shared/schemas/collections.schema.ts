import * as z from "zod";
import {MediaType, PrivacyType} from "@/shared/utils/enums";
import {MEDIA_FILTER_NAME_MAX_LENGTH} from "@/shared/utils/constants";
import {
    mediaBrowseFiltersBaseSchema,
    type MediaBrowseFilters,
    type MediaFilterAutocomplete,
    safeBrowseSearch,
} from "@/shared/schemas/media-filters.schema";
import {
    coercedPositiveIntFieldSchema,
    mediaTypeMediaIdSchema,
    searchValidator,
    simpleSearchSchema,
    type SimpleSearch,
} from "@/shared/schemas/common.schema";


export type CreateCollection = z.infer<typeof createCollectionSchema>;
export type CollectionItem = CreateCollection["items"][number];
export type CommunitySearch = SimpleSearch;
export type CollectionFilterSearch = MediaFilterAutocomplete & {
    collectionId: number;
    library?: MediaBrowseFilters["library"];
};


export const createCollectionSchema = z.object({
    ordered: z.boolean(),
    privacy: z.enum(PrivacyType),
    items: z.array(z.object({
        mediaId: z.number().int().positive(),
        mediaType: z.enum(MediaType),
        mediaName: z.string().optional(),
        mediaCover: z.string().optional(),
        annotation: z.string().trim().max(500).nullish(),
    })).min(1, "Collection must contain at least 1 item.").max(500, "Collection cannot contain more than 500 items."),
    description: z.string().trim().max(400, "Description cannot exceed 400 characters").nullish(),
    title: z.string().trim()
        .min(3, "Title must be at least 3 characters long")
        .max(MEDIA_FILTER_NAME_MAX_LENGTH, `Title is too long (max ${MEDIA_FILTER_NAME_MAX_LENGTH} characters)`),
});

export const updateCollectionSchema = createCollectionSchema.extend({
    collectionId: coercedPositiveIntFieldSchema,
});

export const collectionDetailsReadSchema = mediaBrowseFiltersBaseSchema.extend({
    collectionId: coercedPositiveIntFieldSchema,
});

export const collectionMediaItemActionSchema = mediaTypeMediaIdSchema.extend({
    collectionId: coercedPositiveIntFieldSchema,
});

const parseFromCommunity = (raw: unknown): SimpleSearch | undefined => {
    if (!raw || typeof raw !== "object") return undefined;
    const parsed = simpleSearchSchema.safeParse(raw);
    return parsed.success ? parsed.data : undefined;
};

export const validateCollectionBrowseSearch = safeBrowseSearch(mediaBrowseFiltersBaseSchema, {
    fromCommunity: parseFromCommunity,
});

export const validateCollectionNavigation = searchValidator((raw) => ({
    fromCommunity: parseFromCommunity(raw.fromCommunity),
}));
