import * as z from "zod";
import {MediaCategory, MediaType} from "@/lib/utils/enums";
import {getMediaDefinition} from "@/lib/media-definitions/definition.registry";
import {mediaCatalogBrowseFiltersSchema} from "@/lib/schemas/media-filters.schema";
import {mediaTypeFieldSchema, mediaTypeMediaIdSchema, simpleSearchSchema} from "@/lib/schemas/common.schema";


export type EditMediaDetailsInput = z.input<MediaMetadataSchemas[MediaType]>;
export type EditMediaDetailsPayload = EditMediaDetailsPayloadByType[MediaType];
export type EditMediaDetailsPayloadByType = { [T in MediaType]: z.infer<MediaMetadataSchemas[T]> };
export type MediaEditFieldByType = { [T in MediaType]: keyof EditMediaDetailsPayloadByType[T] & string };
type MediaMetadataSchemas = { [T in MediaType]: ReturnType<typeof getMediaDefinition<T>>["metadataSchema"] };


export const mediaCommunityActivitySchema = mediaTypeMediaIdSchema.extend({
    search: simpleSearchSchema,
});


export const externalMediaResolveSchema = z.object({
    apiId: z.coerce.string(),
    mediaType: mediaTypeFieldSchema,
});


const createEditBranch = <T extends MediaType>(mediaType: T) => mediaTypeMediaIdSchema.extend({
    mediaType: z.literal(mediaType),
    payload: getMediaDefinition(mediaType).metadataSchema,
});

export const editMediaDetailsSchema = z.discriminatedUnion("mediaType", [
    createEditBranch(MediaType.SERIES),
    createEditBranch(MediaType.ANIME),
    createEditBranch(MediaType.MOVIES),
    createEditBranch(MediaType.GAMES),
    createEditBranch(MediaType.BOOKS),
    createEditBranch(MediaType.MANGA),
]);


export const mediaCategoryParamsSchema = z.object({
    name: z.string(),
    category: z.enum(MediaCategory),
    mediaType: mediaTypeFieldSchema,
});


export const mediaCategoryDetailsSchema = mediaCategoryParamsSchema.extend({
    filters: z.strictObject(mediaCatalogBrowseFiltersSchema.shape),
});


export const createMediaEditPayloadSchema = <T extends MediaType>(mediaType: T, editableFields: readonly MediaEditFieldByType[T][]) => {
    const schema: z.ZodObject<z.core.$ZodShape, z.core.$strict> = getMediaDefinition(mediaType).metadataSchema;
    const mask = Object.fromEntries(editableFields.map(field => [field, true])) as Record<string, true>;

    // Selected fields are dynamic; all catalog fields are optional in payload type
    return schema.pick(mask) as MediaMetadataSchemas[T];
};
