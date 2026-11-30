import {type ImportMediaType, MediaType} from "@/lib/utils/enums";
import {MediaModule} from "@/lib/server/core/container/media.module";
import {ImportService} from "@/lib/server/domain/imports/import.service";
import {ProviderModule} from "@/lib/server/core/container/provider.module";
import {ImportRepository} from "@/lib/server/domain/imports/import.repository";
import {createGamesMatcher} from "@/lib/server/domain/media/games/games.matcher";
import {createBooksMatcher} from "@/lib/server/domain/media/books/books.matcher";
import {createMangaMatcher} from "@/lib/server/domain/media/manga/manga.matcher";
import {createMoviesMatcher} from "@/lib/server/domain/media/movies/movies.matcher";
import {ImportJobProcessor} from "@/lib/server/domain/imports/import-job.processor";
import {createAutoTvMatcher, createTvMatcher} from "@/lib/server/domain/media/tv/tv.matcher";
import type {MediaMatcher} from "@/lib/server/domain/imports/matchers/media.matcher";


export function setupImportModule(mediaModule: MediaModule, providerModule: ProviderModule) {
    const externalProviderRegistry = providerModule.registries.externalProviders;
    const ingestionServiceRegistry = providerModule.registries.ingestionServices;

    const importRepository = ImportRepository;
    const importService = new ImportService(importRepository);

    const matchers: Record<ImportMediaType, MediaMatcher> = {
        series: createTvMatcher(
            MediaType.SERIES,
            mediaModule.services.series,
            externalProviderRegistry.get(MediaType.SERIES),
            ingestionServiceRegistry.get(MediaType.SERIES),
        ),
        anime: createTvMatcher(
            MediaType.ANIME,
            mediaModule.services.anime,
            externalProviderRegistry.get(MediaType.ANIME),
            ingestionServiceRegistry.get(MediaType.ANIME),
        ),
        tv: createAutoTvMatcher(
            {
                [MediaType.SERIES]: mediaModule.services.series,
                [MediaType.ANIME]: mediaModule.services.anime,
            },
            externalProviderRegistry.get(MediaType.SERIES),
            {
                [MediaType.SERIES]: ingestionServiceRegistry.get(MediaType.SERIES),
                [MediaType.ANIME]: ingestionServiceRegistry.get(MediaType.ANIME),
            },
        ),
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
