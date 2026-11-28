import {formatNumber} from "@/lib/utils/formatting/number";
import {AchievementCategory, MediaType} from "@/lib/utils/enums";
import type {AchievementRarityTier} from "@/lib/types/achievements.types";


export const RARITY_MIN_LEVEL = 5;

export const RARE_RARITY_THRESHOLD = 10;

export const ULTRA_RARE_RARITY_THRESHOLD = 3;


const MEDIA_TYPE_SET = new Set<string>(Object.values(MediaType));


export const NON_MEDIA_ACHIEVEMENT_CATEGORIES = [
    AchievementCategory.GENERAL,
    AchievementCategory.MINIGAMES,
    AchievementCategory.COMMUNITY,
    AchievementCategory.SECRETS,
] as const;


export const ACHIEVEMENT_CATEGORY_LABELS: Record<AchievementCategory, string> = {
    [AchievementCategory.SERIES]: "Series",
    [AchievementCategory.ANIME]: "Anime",
    [AchievementCategory.MOVIES]: "Movies",
    [AchievementCategory.GAMES]: "Games",
    [AchievementCategory.BOOKS]: "Books",
    [AchievementCategory.MANGA]: "Manga",
    [AchievementCategory.GENERAL]: "General",
    [AchievementCategory.MINIGAMES]: "Minigames",
    [AchievementCategory.COMMUNITY]: "Community",
    [AchievementCategory.SECRETS]: "Secrets",
};


const UNIT_RULES: Array<[RegExp, [singular: string, plural: string]]> = [
    [/_hours_|_time_/, ["hour", "hours"]],
    [/_episodes_/, ["episode", "episodes"]],
    [/_pages_/, ["page", "pages"]],
    [/_chapters_/, ["chapter", "chapters"]],
    [/_genres_/, ["genre", "genres"]],
    [/_languages_/, ["language", "languages"]],
    [/_countries_/, ["country", "countries"]],
    [/_franchises_/, ["franchise", "franchises"]],
    [/_season_rated_/, ["season", "seasons"]],
    [/_perspectives_/, ["perspective", "perspectives"]],
    [/_networks_/, ["network", "networks"]],
    [/_platforms_/, ["platform", "platforms"]],
    [/_rewatch_|_redo_/, ["rewatch", "rewatches"]],
    [/_decades_/, ["decade", "decades"]],
    [/_active_months_/, ["month", "months"]],
    [/_polymath_|_full_house|_crossover/, ["media type", "media types"]],
    [/_streak_/, ["day", "days"]],
    [/_wins_/, ["win", "wins"]],
    [/_wcf_(?:score|mixed)_/, ["round", "rounds"]],
    [/_wcf_runs_/, ["run", "runs"]],
    [/_liked/, ["like", "likes"]],
    [/_annotated/, ["annotation", "annotations"]],
    [/_supporter/, ["collection", "collections"]],
    [/_tags_/, ["tag", "tags"]],
    [/^movies_/, ["movie", "movies"]],
    [/^series_/, ["series", "series"]],
    [/^anime_/, ["anime", "anime"]],
    [/^games_/, ["game", "games"]],
    [/^books_/, ["book", "books"]],
    [/^manga_/, ["manga", "manga"]],
];


export const isMediaAchievementCategory = (category: AchievementCategory): category is MediaType => {
    return MEDIA_TYPE_SET.has(category);
}


export const getAchievementRarityTier = (rarity: number | null | undefined): AchievementRarityTier => {
    if (rarity === null || rarity === undefined || rarity <= 0) return "common";
    if (rarity < ULTRA_RARE_RARITY_THRESHOLD) return "ultra";
    if (rarity < RARE_RARITY_THRESHOLD) return "rare";

    return "common";
};


export const isRareAchievement = (rarity: number | null | undefined) => {
    return rarity !== null && rarity !== undefined && rarity > 0 && rarity < RARE_RARITY_THRESHOLD;
}


export const getRaritySortValue = (rarity: number | null | undefined) => {
    return rarity !== null && rarity !== undefined && rarity > 0 ? rarity : 101;
}


export const formatAchievementCount = (count: number, floorFraction = false) => {
    const displayValue = floorFraction ? Math.floor(count * 10) / 10 : count;

    if (Number.isInteger(displayValue)) return formatNumber(displayValue);
    const [intPart, fracPart] = displayValue.toFixed(1).split(".");

    return fracPart === "0" ? formatNumber(Number(intPart)) : `${formatNumber(Number(intPart))}.${fracPart}`;
};


export const formatAchievementRemaining = (codeName: string, remaining: number) => {
    const rounded = Number(remaining.toFixed(1));
    const safeRemaining = rounded > 0 ? rounded : 0.1;

    const match = UNIT_RULES.find(([pattern]) => pattern.test(codeName));
    const [singular, plural] = match ? match[1] : ["title", "titles"];

    return `${formatAchievementCount(safeRemaining)} ${safeRemaining === 1 ? singular : plural}`;
};
