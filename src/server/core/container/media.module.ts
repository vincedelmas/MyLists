import {createTvModule} from "@/server/domain/media/tv";
import {createBooksModule} from "@/server/domain/media/books";
import {createGamesModule} from "@/server/domain/media/games";
import {createMangaModule} from "@/server/domain/media/manga";
import {createMoviesModule} from "@/server/domain/media/movies";
import {createMediaRegistry} from "@/server/domain/media/media.registries";
import {animeServerDefinition} from "@/server/media-definitions/tv.definition";
import {seriesServerDefinition} from "@/server/media-definitions/tv.definition";


export function setupMediaModule() {
    const series = createTvModule(seriesServerDefinition);
    const anime = createTvModule(animeServerDefinition);
    const movies = createMoviesModule();
    const games = createGamesModule();
    const books = createBooksModule();
    const manga = createMangaModule();
    const modules = [series, anime, movies, games, books, manga];

    return {
        repositories: {
            series: series.repository,
            anime: anime.repository,
            movies: movies.repository,
            games: games.repository,
            books: books.repository,
            manga: manga.repository,
        },
        services: {
            series: series.service,
            anime: anime.service,
            movies: movies.service,
            games: games.service,
            books: books.service,
            manga: manga.service,
        },
        registries: {
            mediaService: createMediaRegistry(modules, "service"),
            mediaStatistics: createMediaRegistry(modules, "statistics"),
            mediaRepository: createMediaRegistry(modules, "repository"),
            mediaAchievements: createMediaRegistry(modules, "achievements"),
            mediaMonthlyActivity: createMediaRegistry(modules, "monthlyActivity"),
        },
    };
}


export type MediaModule = ReturnType<typeof setupMediaModule>;
