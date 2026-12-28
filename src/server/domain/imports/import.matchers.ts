import {lazy} from "@/server/core/lazy";
import {createTvMatcher} from "@/server/domain/media/tv/tv.matcher";
import {type ImportMediaType, MediaType} from "@/shared/utils/enums";
import type {MediaMatcher} from "@/server/domain/imports/media.matcher";
import {createGamesMatcher} from "@/server/domain/media/games/games.matcher";
import {createBooksMatcher} from "@/server/domain/media/books/books.matcher";
import {createMangaMatcher} from "@/server/domain/media/manga/manga.matcher";
import {createMoviesMatcher} from "@/server/domain/media/movies/movies.matcher";
import {getMediaModule, type MediaModuleByType} from "@/server/domain/media/media.registries";


type ImportMatcherDeps = {
    getExternalProvider<T extends MediaType>(mediaType: T): ReturnType<MediaModuleByType[T]["getExternalProvider"]>;
    getIngestionService<T extends MediaType>(mediaType: T): ReturnType<MediaModuleByType[T]["getIngestionService"]>;
};


const defaultMatcherDeps: ImportMatcherDeps = {
    getExternalProvider: <T extends MediaType>(mediaType: T) =>
        getMediaModule(mediaType).getExternalProvider() as ReturnType<MediaModuleByType[T]["getExternalProvider"]>,
    getIngestionService: <T extends MediaType>(mediaType: T) =>
        getMediaModule(mediaType).getIngestionService() as ReturnType<MediaModuleByType[T]["getIngestionService"]>,
};


export const createImportMatcherRegistry = (deps: ImportMatcherDeps = defaultMatcherDeps) => {
    const getTvServices = lazy(() => ({
        [MediaType.ANIME]: getMediaModule(MediaType.ANIME).service,
        [MediaType.SERIES]: getMediaModule(MediaType.SERIES).service,
    }));

    const getTvIngestion = lazy(() => ({
        [MediaType.ANIME]: deps.getIngestionService(MediaType.ANIME),
        [MediaType.SERIES]: deps.getIngestionService(MediaType.SERIES),
    }));

    const matchers: Record<ImportMediaType, () => MediaMatcher> = {
        series: lazy(() => createTvMatcher(MediaType.SERIES, getTvServices(), deps.getExternalProvider(MediaType.SERIES), getTvIngestion())),
        anime: lazy(() => createTvMatcher(MediaType.ANIME, getTvServices(), deps.getExternalProvider(MediaType.ANIME), getTvIngestion())),
        tv: lazy(() => createTvMatcher("tv", getTvServices(), deps.getExternalProvider(MediaType.SERIES), getTvIngestion())),
        movies: lazy(() => createMoviesMatcher(
            getMediaModule(MediaType.MOVIES).service,
            deps.getExternalProvider(MediaType.MOVIES),
            deps.getIngestionService(MediaType.MOVIES),
        )),
        games: lazy(() => createGamesMatcher(
            getMediaModule(MediaType.GAMES).service,
            deps.getExternalProvider(MediaType.GAMES),
            deps.getIngestionService(MediaType.GAMES),
        )),
        books: lazy(() => createBooksMatcher(
            getMediaModule(MediaType.BOOKS).service,
            deps.getExternalProvider(MediaType.BOOKS),
            deps.getIngestionService(MediaType.BOOKS),
        )),
        manga: lazy(() => createMangaMatcher(
            getMediaModule(MediaType.MANGA).service,
            deps.getExternalProvider(MediaType.MANGA),
            deps.getIngestionService(MediaType.MANGA),
        )),
    };

    return {
        get: (mediaType: ImportMediaType) => matchers[mediaType](),
    };
};


const getDefaultMatcherRegistry = lazy(() => createImportMatcherRegistry());


export const getImportMatcher = (mediaType: ImportMediaType) => getDefaultMatcherRegistry().get(mediaType);
