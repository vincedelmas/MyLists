import {MediaType} from "@/shared/utils/enums";
import {booksTheme} from "@/client/components/media/books/books.theme";
import {gamesTheme} from "@/client/components/media/games/games.theme";
import {mangaTheme} from "@/client/components/media/manga/manga.theme";
import {moviesTheme} from "@/client/components/media/movies/movies.theme";
import {animeTheme, seriesTheme} from "@/client/components/media/tv/tv.theme";


// Keep themes independent of component configs: shared UI also needs these icons
const mediaThemes = {
    [MediaType.SERIES]: seriesTheme,
    [MediaType.ANIME]: animeTheme,
    [MediaType.MOVIES]: moviesTheme,
    [MediaType.GAMES]: gamesTheme,
    [MediaType.BOOKS]: booksTheme,
    [MediaType.MANGA]: mangaTheme,
} as const satisfies Record<MediaType, { mediaType: MediaType }>;


export const getMediaTheme = (mediaType: MediaType) => {
    return mediaThemes[mediaType];
};


export const MEDIA_THEME_COLORS = {
    [MediaType.SERIES]: `var(--${MediaType.SERIES})`,
    [MediaType.ANIME]: `var(--${MediaType.ANIME})`,
    [MediaType.MOVIES]: `var(--${MediaType.MOVIES})`,
    [MediaType.GAMES]: `var(--${MediaType.GAMES})`,
    [MediaType.BOOKS]: `var(--${MediaType.BOOKS})`,
    [MediaType.MANGA]: `var(--${MediaType.MANGA})`,
} as const satisfies Record<MediaType, string>;
