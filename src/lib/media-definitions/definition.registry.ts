import type z from "zod";
import {MediaType} from "@/lib/utils/enums";
import {gamesDefinition} from "@/lib/media-definitions/games/games.definition";
import {booksDefinition} from "@/lib/media-definitions/books/books.definition";
import {mangaDefinition} from "@/lib/media-definitions/manga/manga.definition";
import {animeDefinition} from "@/lib/media-definitions/tv/anime/anime.definition";
import {moviesDefinition} from "@/lib/media-definitions/movies/movies.definition";
import type {AnyMediaDefinition, MediaDefinition} from "@/lib/media-definitions/base/media.definition";
import {seriesDefinition} from "@/lib/media-definitions/tv/series/series.definition";
import type {ContinueDefinition} from "@/lib/media-definitions/base/continue.definition";
import type {MediaFilterArraySchema} from "@/lib/media-definitions/base/media-filters";


type DeclaredCommonFilterSchemas = typeof mediaDefinitions[MediaType]["filters"]["common"];
type DeclaredMediaFilterSchemas = typeof mediaDefinitions[MediaType]["filters"]["metadata"];
type ContinueStateByType = { [T in MediaType]: Parameters<NonNullable<MediaDefinitions[T]["continue"]>["getUpdate"]>[0] };
type MediaDefinitions = typeof mediaDefinitions;


export type MediaMetadataFilterKey = MediaFilterKeyFor<MediaType>;
export type MediaCommonFilterKey = MediaCommonFilterKeyFor<MediaType>;
export type MediaCommonFilters = { [Key in MediaCommonFilterKey]?: z.infer<MediaCommonFilterSchemas[Key]> };
export type MediaMetadataFilters = { [Key in MediaMetadataFilterKey]?: z.infer<MediaMetadataFilterSchemas[Key]> };


type MediaCommonFilterKeyFor<T extends MediaType> = T extends MediaType
    ? Extract<keyof typeof mediaDefinitions[T]["filters"]["common"], string>
    : never;


export type MediaFilterKeyFor<T extends MediaType> = T extends MediaType
    ? Extract<keyof typeof mediaDefinitions[T]["filters"]["metadata"], string>
    : never;


export type MediaCommonFilterSchemas = {
    [Key in MediaCommonFilterKey]: Extract<DeclaredCommonFilterSchemas, Record<Key, z.core.$ZodType>>[Key];
};


export type MediaMetadataFilterSchemas = {
    [Key in MediaMetadataFilterKey]: Extract<DeclaredMediaFilterSchemas, Record<Key, MediaFilterArraySchema>>[Key];
};


const mediaDefinitions = {
    [MediaType.SERIES]: seriesDefinition,
    [MediaType.ANIME]: animeDefinition,
    [MediaType.MOVIES]: moviesDefinition,
    [MediaType.BOOKS]: booksDefinition,
    [MediaType.GAMES]: gamesDefinition,
    [MediaType.MANGA]: mangaDefinition,
} as const satisfies Record<MediaType, AnyMediaDefinition>;


export const ALL_MEDIA_TYPES: readonly MediaType[] = [
    MediaType.SERIES,
    MediaType.ANIME,
    MediaType.MOVIES,
    MediaType.BOOKS,
    MediaType.GAMES,
    MediaType.MANGA,
];


export const RELEASE_NOTIFICATION_MEDIA_TYPES = ALL_MEDIA_TYPES.filter(m => mediaDefinitions[m].releaseNotifications);


export const mediaCommonFilterSchemas = Object.fromEntries(
    ALL_MEDIA_TYPES.flatMap(mediaType => Object.entries(mediaDefinitions[mediaType].filters.common)),
) as unknown as MediaCommonFilterSchemas;


export function getMediaDefinition<T extends MediaType>(mediaType: T): Omit<MediaDefinition<T>, "filters" | "metadataSchema" | "continue"> & {
    filters: typeof mediaDefinitions[T]["filters"];
    metadataSchema: typeof mediaDefinitions[T]["metadataSchema"];
    continue: ContinueDefinition<ContinueStateByType[T]> | (T extends typeof MediaType.MOVIES ? null : never);
};


export function getMediaDefinition(mediaType: MediaType) {
    return mediaDefinitions[mediaType];
}
