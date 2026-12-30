import {MediaType} from "@/shared/utils/enums";
import {booksMediaConfig} from "@/client/components/media/books/books.media-config";
import {gamesMediaConfig} from "@/client/components/media/games/games.media-config";
import {mangaMediaConfig} from "@/client/components/media/manga/manga.media-config";
import {moviesMediaConfig} from "@/client/components/media/movies/movies.media-config";
import {animeMediaConfig, seriesMediaConfig} from "@/client/components/media/tv/tv.media-config";
import type {MediaClientConfig, MediaConfigRegistry} from "@/client/components/media/media-config.types";


const mediaConfig: MediaConfigRegistry = {
    [MediaType.SERIES]: seriesMediaConfig,
    [MediaType.ANIME]: animeMediaConfig,
    [MediaType.MOVIES]: moviesMediaConfig,
    [MediaType.GAMES]: gamesMediaConfig,
    [MediaType.BOOKS]: booksMediaConfig,
    [MediaType.MANGA]: mangaMediaConfig,
};


export const getMediaConfig = <T extends MediaType>(mediaType: T): MediaClientConfig<T> => {
    return mediaConfig[mediaType];
};
