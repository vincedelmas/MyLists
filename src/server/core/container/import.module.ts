import {type ImportMediaType, MediaType} from "@/shared/utils/enums";
import {MediaModule} from "@/server/core/container/media.module";
import {createTvMatcher} from "@/server/domain/media/tv/tv.matcher";
import {ImportService} from "@/server/domain/imports/import.service";
import {ProviderModule} from "@/server/core/container/provider.module";
import {ImportRepository} from "@/server/domain/imports/import.repository";
import {createGamesMatcher} from "@/server/domain/media/games/games.matcher";
import {createBooksMatcher} from "@/server/domain/media/books/books.matcher";
import {createMangaMatcher} from "@/server/domain/media/manga/manga.matcher";
import {createMoviesMatcher} from "@/server/domain/media/movies/movies.matcher";
import {ImportJobProcessor} from "@/server/domain/imports/import-job.processor";
import type {MediaMatcher} from "@/server/domain/imports/media.matcher";


export function setupImportModule(mediaModule: MediaModule, providerModule: ProviderModule) {
    const externalProviderRegistry = providerModule.registries.externalProviders;
    const ingestionServiceRegistry = providerModule.registries.ingestionServices;

    const importRepository = ImportRepository;
    const importService = new ImportService(importRepository);

    const tvServices = {
        [MediaType.ANIME]: mediaModule.services.anime,
        [MediaType.SERIES]: mediaModule.services.series,
    };
    const tvIngestion = {
        [MediaType.ANIME]: ingestionServiceRegistry.get(MediaType.ANIME),
        [MediaType.SERIES]: ingestionServiceRegistry.get(MediaType.SERIES),
    };

    const matchers: Record<ImportMediaType, MediaMatcher> = {
        series: createTvMatcher(MediaType.SERIES, tvServices, externalProviderRegistry.get(MediaType.SERIES), tvIngestion),
        anime: createTvMatcher(MediaType.ANIME, tvServices, externalProviderRegistry.get(MediaType.ANIME), tvIngestion),
        tv: createTvMatcher("tv", tvServices, externalProviderRegistry.get(MediaType.SERIES), tvIngestion),
        movies: createMoviesMatcher(
            mediaModule.services.movies,
            externalProviderRegistry.get(MediaType.MOVIES),
            ingestionServiceRegistry.get(MediaType.MOVIES),
        ),
        games: createGamesMatcher(
            mediaModule.services.games,
            externalProviderRegistry.get(MediaType.GAMES),
            ingestionServiceRegistry.get(MediaType.GAMES),
        ),
        books: createBooksMatcher(
            mediaModule.services.books,
            externalProviderRegistry.get(MediaType.BOOKS),
            ingestionServiceRegistry.get(MediaType.BOOKS),
        ),
        manga: createMangaMatcher(
            mediaModule.services.manga,
            externalProviderRegistry.get(MediaType.MANGA),
            ingestionServiceRegistry.get(MediaType.MANGA),
        ),
    };

    const importMatcher = {
        get: (mediaType: ImportMediaType) => matchers[mediaType],
    };

    const importProcessor = new ImportJobProcessor(importService, importMatcher);

    return {
        repositories: {
            imports: importRepository,
        },
        services: {
            importProcessor,
            imports: importService,
        },
        registries: {
            importMatcher,
        },
    };
}


export type ImportModule = ReturnType<typeof setupImportModule>;
