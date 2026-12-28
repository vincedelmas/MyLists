import {MediaType} from "@/shared/utils/enums";
import {createMediaRegistry, getMediaModule} from "@/server/domain/media/media.registries";


export function setupMediaModule() {
    const series = getMediaModule(MediaType.SERIES);
    const anime = getMediaModule(MediaType.ANIME);
    const movies = getMediaModule(MediaType.MOVIES);
    const games = getMediaModule(MediaType.GAMES);
    const books = getMediaModule(MediaType.BOOKS);
    const manga = getMediaModule(MediaType.MANGA);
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
            mediaAchievements: createMediaRegistry(modules, "achievements"),
            mediaMonthlyActivity: createMediaRegistry(modules, "monthlyActivity"),
        },
    };
}


export type MediaModule = ReturnType<typeof setupMediaModule>;
