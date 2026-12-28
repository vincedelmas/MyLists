import {lazy} from "@/server/core/lazy";
import {MediaType} from "@/shared/utils/enums";
import {createTvModule} from "@/server/domain/media/tv/tv.module";
import {createBooksModule} from "@/server/domain/media/books/books.module";
import {createGamesModule} from "@/server/domain/media/games/games.module";
import {createMangaModule} from "@/server/domain/media/manga/manga.module";
import {createMoviesModule} from "@/server/domain/media/movies/movies.module";
import type {MonthlyActivityMediaRef} from "@/shared/types/activity.types";
import type {MonthlyActivityMedia} from "@/server/domain/media/base/base.monthly-activity";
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


export function resolveMonthlyActivityMedia(activities: MonthlyActivityMediaRef[], userId?: number) {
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
