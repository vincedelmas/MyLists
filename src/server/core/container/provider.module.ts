import type {MediaModule} from "@/server/core/container/media.module";
import {createMediaRegistry} from "@/server/domain/media/media.registries";
import {createGBooksBooksProvider} from "@/server/api-providers/gbooks-books.provider";
import {createMediaIngestionService} from "@/server/api-providers/media-ingestion.service";
import {createMalMangaProvider, createMangaIngestionService} from "@/server/api-providers/mal-manga.provider";
import {createGamesIngestionService, createIgdbGamesProvider} from "@/server/api-providers/igdb-games.provider";
import {createMoviesIngestionService, createTmdbMoviesProvider} from "@/server/api-providers/tmdb-movies.provider";
import {animeServerDefinition, seriesServerDefinition} from "@/server/media-definitions/tv.definition";
import {createGBooksApi, createHltbApi, createIgdbApi, createMalApi, createTmdbApi} from "@/server/api-providers/api";
import {createAnimeIngestionService, createSeriesIngestionService, createTmdbTvProvider} from "@/server/api-providers/tmdb-tv.provider";


export const setupApiClientsModule = async () => {
    const [hltbClient, igdbClient, tmdbClient, malClient, gBookClient] = await Promise.all([
        createHltbApi(),
        createIgdbApi(),
        createTmdbApi(),
        createMalApi(),
        createGBooksApi(),
    ]);

    return {
        mal: malClient,
        igdb: igdbClient,
        hltb: hltbClient,
        tmdb: tmdbClient,
        gBook: gBookClient,
    };
};


export type ApiClientModule = Awaited<ReturnType<typeof setupApiClientsModule>>;


export function setupProviderModule(mediaModule: MediaModule, apiClientModule: ApiClientModule) {
    const apiClients = apiClientModule;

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
