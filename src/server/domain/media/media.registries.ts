import {lazy} from "@/server/core/lazy";
import {ApiProviderType, MediaType} from "@/shared/utils/enums";
import {createTvModule} from "@/server/domain/media/tv/tv.module";
import {createBooksModule} from "@/server/domain/media/books/books.module";
import {createGamesModule} from "@/server/domain/media/games/games.module";
import {createMangaModule} from "@/server/domain/media/manga/manga.module";
import {createMoviesModule} from "@/server/domain/media/movies/movies.module";
import type {HighlightedMediaRef} from "@/shared/schemas/user-settings.schema";
import {ALL_MEDIA_TYPES, getMediaDefinition} from "@/shared/media-definitions/definition.registry";
import type {MonthlyActivityMedia} from "@/server/domain/media/base/base.monthly-activity";
import {animeServerDefinition, seriesServerDefinition} from "@/server/domain/media/tv/tv.definition";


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


export type MediaDefinitionFor<T extends MediaType> = MediaModuleByType[T]["definition"];


export function getMediaModule<T extends MediaType>(mediaType: T): MediaModuleByType[T] {
    return mediaModuleGetters[mediaType]() as MediaModuleByType[T];
}


export function getMediaModuleForProvider(provider: Exclude<ApiProviderType, typeof ApiProviderType.USERS>) {
    const mediaType = ALL_MEDIA_TYPES.find(mt => getMediaDefinition(mt).externalSearch.provider === provider)!;
    return getMediaModule(mediaType);
}


export function resolveMonthlyActivityMedia(activities: HighlightedMediaRef[], userId?: number) {
    const mediaTypes = [...new Set(activities.map((activity) => activity.mediaType))];
    const mediaDetailsByType = new Map<MediaType, Map<number, MonthlyActivityMedia>>();

    for (const mediaType of mediaTypes) {
        const mediaIds = activities
            .filter((activity) => activity.mediaType === mediaType)
            .map((activity) => activity.mediaId);

        const mediaDetails = getMediaModule(mediaType).monthlyActivity.getMediaByIds(mediaIds, userId);
        mediaDetailsByType.set(mediaType, new Map(mediaDetails.map((media) => [media.id, media])));
    }

    return mediaDetailsByType;
}
