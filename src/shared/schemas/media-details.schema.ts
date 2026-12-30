import * as z from "zod";
import {MediaCategory, MediaType} from "@/shared/utils/enums";
import {ALL_MEDIA_TYPES, getMediaDefinition} from "@/shared/media-definitions/definition.registry";
import {MEDIA_CATALOG_SORT_KEYS} from "@/shared/media-definitions/base/media-sorting";
import {mediaBrowseFiltersBaseSchema, safeBrowseSearch} from "@/shared/schemas/media-filters.schema";
import {isMediaType, mediaTypeMediaIdSchema, simpleSearchSchema} from "@/shared/schemas/common.schema";


export type EditMediaDetailsInput = z.input<MediaMetadataSchemas[MediaType]>;
export type EditMediaDetailsPayload = EditMediaDetailsPayloadByType[MediaType];
export type EditMediaDetailsPayloadByType = { [T in MediaType]: z.infer<MediaMetadataSchemas[T]> };
export type MediaEditFieldByType = { [T in MediaType]: keyof EditMediaDetailsPayloadByType[T] & string };
type MediaMetadataSchemas = { [T in MediaType]: ReturnType<typeof getMediaDefinition<T>>["metadataSchema"] };


export const mediaCommunityActivitySchema = mediaTypeMediaIdSchema.extend({
    search: simpleSearchSchema,
});


const createEditBranch = <T extends MediaType>(mediaType: T) => mediaTypeMediaIdSchema.extend({
    mediaType: z.literal(mediaType),
    payload: getMediaDefinition(mediaType).metadataSchema,
});

type EditMediaBranch<T extends MediaType = MediaType> = T extends MediaType
    ? ReturnType<typeof createEditBranch<T>>
    : never;

export const editMediaDetailsSchema = z.discriminatedUnion(
    "mediaType",
    ALL_MEDIA_TYPES.map(createEditBranch) as [EditMediaBranch, ...EditMediaBranch[]],
);


export const mediaCategoryDetailsSchema = z.object({
    name: z.string(),
    category: z.enum(MediaCategory),
    mediaType: z.enum(MediaType),
    filters: z.strictObject({
        page: mediaBrowseFiltersBaseSchema.shape.page,
        search: mediaBrowseFiltersBaseSchema.shape.search,
        library: mediaBrowseFiltersBaseSchema.shape.library,
        sorting: z.enum(["default", ...MEDIA_CATALOG_SORT_KEYS]).optional(),
    }),
});

export const validateMediaCatalogBrowseSearch = safeBrowseSearch(mediaCategoryDetailsSchema.shape.filters);

const validCategories = new Set<string>(Object.values(MediaCategory));

export const parseMediaCategoryParams = {
    parse: (params: Record<string, string>) => (
        isMediaType(params.mediaType) && validCategories.has(params.category) && typeof params.name === "string"
            ? { name: params.name, category: params.category as MediaCategory, mediaType: params.mediaType }
            : false as const
    ),
};


export const createMediaEditPayloadSchema = <T extends MediaType>(mediaType: T, editableFields: readonly MediaEditFieldByType[T][]) => {
    const schema: z.ZodObject<z.core.$ZodShape, z.core.$strict> = getMediaDefinition(mediaType).metadataSchema;
    const mask = Object.fromEntries(editableFields.map(field => [field, true])) as Record<string, true>;

    // Selected fields are dynamic; all catalog fields are optional in payload type
    return schema.pick(mask) as MediaMetadataSchemas[T];
};
