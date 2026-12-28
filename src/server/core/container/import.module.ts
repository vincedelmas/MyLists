import {lazy} from "@/server/core/lazy";
import {MediaModule} from "@/server/core/container/media.module";
import {createTvMatcher} from "@/server/domain/media/tv/tv.matcher";
import {ImportService} from "@/server/domain/imports/import.service";
import {type ImportMediaType, MediaType} from "@/shared/utils/enums";
import {ProviderModule} from "@/server/core/container/provider.module";
import type {MediaMatcher} from "@/server/domain/imports/media.matcher";
import {ImportRepository} from "@/server/domain/imports/import.repository";
import {createGamesMatcher} from "@/server/domain/media/games/games.matcher";
import {createBooksMatcher} from "@/server/domain/media/books/books.matcher";
import {createMangaMatcher} from "@/server/domain/media/manga/manga.matcher";
import {createMoviesMatcher} from "@/server/domain/media/movies/movies.matcher";
import {ImportJobProcessor} from "@/server/domain/imports/import-job.processor";


export function setupImportModule(mediaModule: MediaModule, providerModule: ProviderModule) {
    const importService = new ImportService(ImportRepository);
    const externalProviderRegistry = providerModule.registries.externalProviders;
    const ingestionServiceRegistry = providerModule.registries.ingestionServices;

    const tvServices = {
        [MediaType.ANIME]: mediaModule.services.anime,
        [MediaType.SERIES]: mediaModule.services.series,
    };

    const getTvIngestion = lazy(() => ({
        [MediaType.ANIME]: ingestionServiceRegistry.get(MediaType.ANIME),
        [MediaType.SERIES]: ingestionServiceRegistry.get(MediaType.SERIES),
    }));

    const matchers: Record<ImportMediaType, () => MediaMatcher> = {
        series: lazy(() => createTvMatcher(MediaType.SERIES, tvServices, externalProviderRegistry.get(MediaType.SERIES), getTvIngestion())),
        anime: lazy(() => createTvMatcher(MediaType.ANIME, tvServices, externalProviderRegistry.get(MediaType.ANIME), getTvIngestion())),
        tv: lazy(() => createTvMatcher("tv", tvServices, externalProviderRegistry.get(MediaType.SERIES), getTvIngestion())),
        movies: lazy(() => createMoviesMatcher(
            mediaModule.services.movies,
            externalProviderRegistry.get(MediaType.MOVIES),
            ingestionServiceRegistry.get(MediaType.MOVIES),
        )),
        games: lazy(() => createGamesMatcher(
            mediaModule.services.games,
            externalProviderRegistry.get(MediaType.GAMES),
            ingestionServiceRegistry.get(MediaType.GAMES),
        )),
        books: lazy(() => createBooksMatcher(
            mediaModule.services.books,
            externalProviderRegistry.get(MediaType.BOOKS),
            ingestionServiceRegistry.get(MediaType.BOOKS),
        )),
        manga: lazy(() => createMangaMatcher(
            mediaModule.services.manga,
            externalProviderRegistry.get(MediaType.MANGA),
            ingestionServiceRegistry.get(MediaType.MANGA),
        )),
    };

    const importMatcher = {
        get: (mediaType: ImportMediaType) => matchers[mediaType](),
    };

    const importProcessor = new ImportJobProcessor(importService, importMatcher);

    return {
        services: {
            importProcessor,
            imports: importService,
        },
        registries: {
            importMatcher,
        },
    };
}
