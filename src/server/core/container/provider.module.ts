import type {CacheManager} from "@/server/core/cache/cache-manager";
import type {MediaModule} from "@/server/core/container/media.module";
import {createMediaRegistry} from "@/server/domain/media/media.registries";
import {createGBooksBooksProvider} from "@/server/api-providers/gbooks-books.provider";
import {createMediaIngestionService} from "@/server/api-providers/media-ingestion.service";
import {animeServerDefinition, seriesServerDefinition} from "@/server/media-definitions/tv.definition";
import {createMalMangaProvider, createMangaIngestionService} from "@/server/api-providers/mal-manga.provider";
import {createGamesIngestionService, createIgdbGamesProvider} from "@/server/api-providers/igdb-games.provider";
import {createMoviesIngestionService, createTmdbMoviesProvider} from "@/server/api-providers/tmdb-movies.provider";
import {createGBooksApi, createHltbApi, createIgdbApi, createMalApi, createTmdbApi} from "@/server/api-providers/api";
import {createAnimeIngestionService, createSeriesIngestionService, createTmdbTvProvider} from "@/server/api-providers/tmdb-tv.provider";


export const setupApiClientsModule = (cacheManager: CacheManager) => ({
    mal: createMalApi(),
    igdb: createIgdbApi(cacheManager),
    hltb: createHltbApi(),
    tmdb: createTmdbApi(cacheManager),
    gBook: createGBooksApi(),
});


type ApiClientModule = ReturnType<typeof setupApiClientsModule>;


export function setupProviderModule(mediaModule: MediaModule, apiClients: ApiClientModule) {
    const externalProviders = {
        series: createTmdbTvProvider(apiClients.tmdb, seriesServerDefinition),
        anime: createTmdbTvProvider(apiClients.tmdb, animeServerDefinition),
        movies: createTmdbMoviesProvider(apiClients.tmdb),
        games: createIgdbGamesProvider(apiClients.igdb),
        books: createGBooksBooksProvider(apiClients.gBook),
        manga: createMalMangaProvider(apiClients.mal),
    };
    const externalProviderRegistry = createMediaRegistry(externalProviders);

    const ingestionServices = {
        series: createSeriesIngestionService(mediaModule.repositories.series, externalProviders.series),
        anime: createAnimeIngestionService(apiClients.mal, mediaModule.repositories.anime, externalProviders.anime),
        movies: createMoviesIngestionService(mediaModule.repositories.movies, externalProviders.movies),
        games: createGamesIngestionService(apiClients.hltb, mediaModule.repositories.games, externalProviders.games),
        books: createMediaIngestionService({ repository: mediaModule.repositories.books, provider: externalProviders.books }),
        manga: createMangaIngestionService(mediaModule.repositories.manga, externalProviders.manga),
    };
    const ingestionServiceRegistry = createMediaRegistry(ingestionServices);

    return {
        registries: {
            externalProviders: externalProviderRegistry,
            ingestionServices: ingestionServiceRegistry,
        },
    }
}


export type ProviderModule = ReturnType<typeof setupProviderModule>;
