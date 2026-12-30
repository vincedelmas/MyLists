import type * as z from "zod";
import {MediaType} from "@/shared/utils/enums";
import {animeDefinition} from "@/shared/media-definitions/tv.definition";
import {seriesDefinition} from "@/shared/media-definitions/tv.definition";
import {gamesDefinition} from "@/shared/media-definitions/games.definition";
import {booksDefinition} from "@/shared/media-definitions/books.definition";
import {mangaDefinition} from "@/shared/media-definitions/manga.definition";
import {moviesDefinition} from "@/shared/media-definitions/movies.definition";
import type {MEDIA_SORT_DEFINITIONS} from "@/shared/media-definitions/base/media-sorting";
import type {ContinueDefinition} from "@/shared/media-definitions/base/continue.definition";
import type {AnyMediaDefinition, MediaDefinition, MediaFilterArraySchema} from "@/shared/media-definitions/base/media.definition";


export type MediaMetadataFilterKey = MediaFilterKeyFor<MediaType>;
export type MediaMetadataFilters = { [Key in MediaMetadataFilterKey]?: z.infer<MediaMetadataFilterSchemas[Key]> };


type MediaDefinitions = typeof mediaDefinitions;
type DeclaredMediaFilterSchemas = typeof mediaDefinitions[MediaType]["filters"]["metadata"];
type ContinueStateByType = { [T in MediaType]: Parameters<NonNullable<MediaDefinitions[T]["continue"]>["getUpdate"]>[0] };


export type ContinueMediaType = {
    [T in MediaType]: MediaDefinitions[T]["continue"] extends null ? never : T;
}[MediaType];


export type ReleaseNotificationMediaType = {
    [T in MediaType]: MediaDefinitions[T]["releaseNotifications"] extends true ? T : never;
}[MediaType];


export type ToggleableMediaType = {
    [T in MediaType]: MediaDefinitions[T]["alwaysActive"] extends true ? never : T;
}[MediaType];


export type TrendMediaType = {
    [T in MediaType]: MediaDefinitions[T]["supportsTrends"] extends true ? T : never;
}[MediaType];


export type WcfMediaType = {
    [T in MediaType]: MediaDefinitions[T]["supportsWcf"] extends true ? T : never;
}[MediaType];


export type RefreshableMediaType = {
    [T in MediaType]: MediaDefinitions[T] extends { refresh: { bulk: false } } ? never : T;
}[MediaType];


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


export const CONTINUE_MEDIA_TYPES = ALL_MEDIA_TYPES.filter(
    (m): m is ContinueMediaType => mediaDefinitions[m].continue !== null,
) as [ContinueMediaType, ...ContinueMediaType[]];


export const RELEASE_NOTIFICATION_MEDIA_TYPES = ALL_MEDIA_TYPES.filter(
    (m): m is ReleaseNotificationMediaType => mediaDefinitions[m].releaseNotifications,
) as [ReleaseNotificationMediaType, ...ReleaseNotificationMediaType[]];


export const TOGGLEABLE_MEDIA_TYPES = ALL_MEDIA_TYPES.filter(
    (m): m is ToggleableMediaType => !mediaDefinitions[m].alwaysActive,
) as [ToggleableMediaType, ...ToggleableMediaType[]];


export const TREND_MEDIA_TYPES = ALL_MEDIA_TYPES.filter(
    (m): m is TrendMediaType => mediaDefinitions[m].supportsTrends,
) as [TrendMediaType, ...TrendMediaType[]];


export const WCF_MEDIA_TYPES = ALL_MEDIA_TYPES.filter(
    (m): m is WcfMediaType => mediaDefinitions[m].supportsWcf,
) as [WcfMediaType, ...WcfMediaType[]];


export const REFRESHABLE_MEDIA_TYPES = ALL_MEDIA_TYPES.filter(
    (m): m is RefreshableMediaType => (mediaDefinitions[m] as AnyMediaDefinition).refresh?.bulk !== false,
) as [RefreshableMediaType, ...RefreshableMediaType[]];


export const REDO_MEDIA_TYPES = ALL_MEDIA_TYPES.filter(m => mediaDefinitions[m].redo !== null);


export const supportsContinue = (mediaType: MediaType): mediaType is ContinueMediaType => {
    return mediaDefinitions[mediaType].continue !== null;
};


export const supportsReleaseNotifications = (mediaType: MediaType): mediaType is ReleaseNotificationMediaType => {
    return mediaDefinitions[mediaType].releaseNotifications;
};


export const isToggleableMediaType = (mediaType: MediaType): mediaType is ToggleableMediaType => {
    return !mediaDefinitions[mediaType].alwaysActive;
};


export const SEARCHABLE_MEDIA_METADATA_KEYS = [...new Set(
    ALL_MEDIA_TYPES.flatMap(mediaType => mediaDefinitions[mediaType].filters.searchableMetadata as readonly MediaMetadataFilterKey[]),
)] as [MediaMetadataFilterKey, ...MediaMetadataFilterKey[]];


export const getPersonalMetadataKeys = (mediaType: MediaType): Set<string> => {
    const filters = mediaDefinitions[mediaType].filters;
    return new Set<string>("personalMetadata" in filters ? filters.personalMetadata : []);
};


export const getMultiValueMediaFilterKeys = (mediaType: MediaType): MediaMetadataFilterKey[] => {
    return [...mediaDefinitions[mediaType].filters.multiValueMetadata] as MediaMetadataFilterKey[];
};


export const isMultiValueMediaFilter = (mediaType: MediaType, field: MediaMetadataFilterKey): boolean => {
    return (mediaDefinitions[mediaType].filters.multiValueMetadata as readonly string[]).includes(field);
};


export function getMediaDefinition<T extends MediaType>(mediaType: T): Omit<
    MediaDefinition<T>,
    "filters" | "metadataSchema" | "updatePayloadSchema" | "continue" | "redo"
> & {
    redo: MediaDefinitions[T]["redo"];
    filters: MediaDefinitions[T]["filters"];
    metadataSchema: MediaDefinitions[T]["metadataSchema"];
    updatePayloadSchema: MediaDefinitions[T]["updatePayloadSchema"];
    continue: [T] extends [ContinueMediaType]
        ? ContinueDefinition<ContinueStateByType[T]>
        : [T] extends [Exclude<MediaType, ContinueMediaType>]
            ? null
            : ContinueDefinition<ContinueStateByType[T]> | null;
};


export function getMediaDefinition(mediaType: MediaType): AnyMediaDefinition {
    return mediaDefinitions[mediaType];
}
