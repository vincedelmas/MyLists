import * as z from "zod";
import {MediaType} from "@/lib/utils/enums";
import {createMediaFiltersSchema} from "@/lib/media-definitions/base/media-filters";
import {getMediaDefinition, type MediaCommonFilters, type MediaMetadataFilters} from "@/lib/media-definitions/definition.registry";


export const mediaTagMatchingSchema = z.enum(["any", "all"]);
export type ScopedMediaFilters = z.infer<typeof scopedMediaFiltersSchema>;
export type ScopedMediaArrayFilterKey = Exclude<keyof ScopedMediaFilterValues, "tagsMatch">;


export type ScopedMediaFilterValues = MediaMetadataFilters & Pick<MediaCommonFilters, "genres" | "tags"> & {
    excludeTags?: MediaCommonFilters["tags"];
    tagsMatch?: z.infer<typeof mediaTagMatchingSchema>;
};


const createScopedMediaFiltersSchema = <Type extends MediaType>(mediaType: Type) => {
    const { common, metadata } = getMediaDefinition(mediaType).filters;
    return createMediaFiltersSchema({
        ...metadata,
        genres: common.genres,
        tags: common.tags,
        excludeTags: common.tags,
        tagsMatch: mediaTagMatchingSchema,
    });
};


export const scopedMediaFiltersSchema = z.strictObject({
    [MediaType.SERIES]: createScopedMediaFiltersSchema(MediaType.SERIES).optional(),
    [MediaType.ANIME]: createScopedMediaFiltersSchema(MediaType.ANIME).optional(),
    [MediaType.MOVIES]: createScopedMediaFiltersSchema(MediaType.MOVIES).optional(),
    [MediaType.BOOKS]: createScopedMediaFiltersSchema(MediaType.BOOKS).optional(),
    [MediaType.GAMES]: createScopedMediaFiltersSchema(MediaType.GAMES).optional(),
    [MediaType.MANGA]: createScopedMediaFiltersSchema(MediaType.MANGA).optional(),
});
