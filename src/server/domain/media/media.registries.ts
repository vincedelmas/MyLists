import {lazy} from "@/server/core/lazy";
import {MediaType} from "@/shared/utils/enums";
import {createTvModule} from "@/server/domain/media/tv";
import {createBooksModule} from "@/server/domain/media/books";
import {createGamesModule} from "@/server/domain/media/games";
import {createMangaModule} from "@/server/domain/media/manga";
import {createMoviesModule} from "@/server/domain/media/movies";
import {animeServerDefinition, seriesServerDefinition} from "@/server/media-definitions/tv.definition";


const mediaModuleGetters = {
    [MediaType.SERIES]: lazy(() => createTvModule(seriesServerDefinition)),
    [MediaType.ANIME]: lazy(() => createTvModule(animeServerDefinition)),
    [MediaType.MOVIES]: lazy(createMoviesModule),
    [MediaType.GAMES]: lazy(createGamesModule),
    [MediaType.BOOKS]: lazy(createBooksModule),
    [MediaType.MANGA]: lazy(createMangaModule),
};


export type MediaModuleByType = {
    [T in MediaType]: ReturnType<(typeof mediaModuleGetters)[T]>;
};


export function getMediaModule<T extends MediaType>(mediaType: T): MediaModuleByType[T] {
    return mediaModuleGetters[mediaType]() as MediaModuleByType[T];
}


export type MediaStatsRegistry = MediaModuleRegistry<"statistics">;
export type MediaServiceRegistry = MediaModuleRegistry<"service">;
export type MediaMonthlyActivityRegistry = MediaModuleRegistry<"monthlyActivity">;


type MediaModule = MediaModuleByType[MediaType];


type MediaModuleRegistry<TField extends keyof MediaModule> = MediaRegistry<{
    [TModule in MediaModule as TModule["mediaType"]]: TModule[TField];
}>;


export type MediaRegistry<TEntries extends Record<MediaType, unknown>> = {
    get<TMediaType extends MediaType>(mediaType: TMediaType): TEntries[TMediaType];
};


export function createMediaRegistry<const TEntries extends Record<MediaType, unknown>>(entries: TEntries): MediaRegistry<TEntries>;


export function createMediaRegistry<
    const TModules extends readonly { mediaType: MediaType }[],
    TField extends keyof TModules[number]
>(modules: TModules & (MediaType extends TModules[number]["mediaType"] ? unknown : never), field: TField): MediaRegistry<{
    [T in MediaType]: Extract<TModules[number], { mediaType: T }>[TField];
}>;


export function createMediaRegistry(entries: Record<MediaType, unknown> | readonly Record<string, unknown>[], field?: string): MediaRegistry<Record<MediaType, unknown>> {
    const immutableEntries = Object.freeze(field === undefined
        ? { ...entries }
        : Object.fromEntries((entries as readonly Record<string, unknown>[]).map(module => [
            module.mediaType, module[field],
        ]))) as Readonly<Record<MediaType, unknown>>;

    return Object.freeze({
        get(mediaType: MediaType) {
            return immutableEntries[mediaType];
        },
    });
}
