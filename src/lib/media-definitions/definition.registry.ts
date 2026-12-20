import type * as z from "zod";
import {MediaType} from "@/lib/utils/enums";
import {gamesDefinition} from "@/lib/media-definitions/games/games.definition";
import {booksDefinition} from "@/lib/media-definitions/books/books.definition";
import {mangaDefinition} from "@/lib/media-definitions/manga/manga.definition";
import {animeDefinition} from "@/lib/media-definitions/tv/tv.definition";
import {moviesDefinition} from "@/lib/media-definitions/movies/movies.definition";
import {seriesDefinition} from "@/lib/media-definitions/tv/tv.definition";
import type {ContinueDefinition} from "@/lib/media-definitions/base/continue.definition";
import type {MEDIA_SORT_DEFINITIONS} from "@/lib/media-definitions/base/media-sorting";
import type {AnyMediaDefinition, MediaDefinition, MediaFilterArraySchema} from "@/lib/media-definitions/base/media.definition";


type DeclaredMediaFilterSchemas = typeof mediaDefinitions[MediaType]["filters"]["metadata"];
type ContinueStateByType = { [T in MediaType]: Parameters<NonNullable<MediaDefinitions[T]["continue"]>["getUpdate"]>[0] };
type MediaDefinitions = typeof mediaDefinitions;


export type MediaMetadataFilterKey = MediaFilterKeyFor<MediaType>;
export type MediaMetadataFilters = { [Key in MediaMetadataFilterKey]?: z.infer<MediaMetadataFilterSchemas[Key]> };


export type MediaFilterKeyFor<T extends MediaType> = T extends MediaType
    ? Extract<keyof typeof mediaDefinitions[T]["filters"]["metadata"], string>
    : never;


export type MediaSortFieldFor<T extends MediaType> = T extends MediaType
    ? typeof MEDIA_SORT_DEFINITIONS[typeof mediaDefinitions[T]["sorting"]["options"][number]]["field"]
    : never;


type MediaMetadataFilterSchemas = {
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


export const SEARCHABLE_MEDIA_METADATA_KEYS = [...new Set(
    ALL_MEDIA_TYPES.flatMap(mediaType => mediaDefinitions[mediaType].filters.searchableMetadata as readonly MediaMetadataFilterKey[]),
)] as [MediaMetadataFilterKey, ...MediaMetadataFilterKey[]];


export const getMultiValueMediaFilterKeys = (mediaType: MediaType): MediaMetadataFilterKey[] => {
    return [...mediaDefinitions[mediaType].filters.multiValueMetadata] as MediaMetadataFilterKey[];
};


export const isMultiValueMediaFilter = (mediaType: MediaType, field: MediaMetadataFilterKey): boolean => {
    return (mediaDefinitions[mediaType].filters.multiValueMetadata as readonly string[]).includes(field);
};


export function getMediaDefinition<T extends MediaType>(mediaType: T): Omit<MediaDefinition<T>, "filters" | "metadataSchema" | "continue"> & {
    filters: typeof mediaDefinitions[T]["filters"];
    metadataSchema: typeof mediaDefinitions[T]["metadataSchema"];
    continue: ContinueDefinition<ContinueStateByType[T]> | (T extends typeof MediaType.MOVIES ? null : never);
};


export function getMediaDefinition(mediaType: MediaType) {
    return mediaDefinitions[mediaType];
}
