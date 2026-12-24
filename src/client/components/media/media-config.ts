import {ApiProviderType, MediaType} from "@/shared/utils/enums";
import {booksMediaConfig} from "@/client/components/media/books/books.media-config";
import {gamesMediaConfig} from "@/client/components/media/games/games.media-config";
import {mangaMediaConfig} from "@/client/components/media/manga/manga.media-config";
import {moviesMediaConfig} from "@/client/components/media/movies/movies.media-config";
import {animeMediaConfig, seriesMediaConfig} from "@/client/components/media/tv/tv.media-config";
import {AdvancedSearchConfig, MediaClientConfig, MediaConfigRegistry} from "@/client/components/media/media-config.types";


const mediaConfigValues = [
    seriesMediaConfig,
    animeMediaConfig,
    moviesMediaConfig,
    gamesMediaConfig,
    booksMediaConfig,
    mangaMediaConfig,
] as const;


export const mediaConfig: MediaConfigRegistry = Object.fromEntries(mediaConfigValues.map(config => [config.mediaType, config])) as {
    [Config in typeof mediaConfigValues[number] as Config["mediaType"]]: Config;
};


export const getMediaConfig = <T extends MediaType>(mediaType: T): MediaClientConfig<T> => {
    return mediaConfig[mediaType];
};


export const getAdvancedSearchConfig = (provider: ApiProviderType): AdvancedSearchConfig | undefined => {
    return mediaConfigValues.find((config) => config.advancedSearch?.provider === provider)?.advancedSearch;
};
