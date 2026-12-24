import {capitalize} from "@/shared/utils/formatting/text";
import {formatNumber} from "@/shared/utils/formatting/number";
import {AchievementCategory, MediaType} from "@/shared/utils/enums";
import type {AchievementRarityTier} from "@/shared/types/achievements.types";
import {ALL_MEDIA_TYPES, getMediaDefinition} from "@/shared/media-definitions/definition.registry";


export const RARITY_MIN_LEVEL = 5;

export const RARE_RARITY_THRESHOLD = 10;

export const ULTRA_RARE_RARITY_THRESHOLD = 3;


const MEDIA_TYPE_SET = new Set<string>(ALL_MEDIA_TYPES);


export const NON_MEDIA_ACHIEVEMENT_CATEGORIES = [
    AchievementCategory.GENERAL,
    AchievementCategory.MINIGAMES,
    AchievementCategory.COMMUNITY,
    AchievementCategory.SECRETS,
] as const;


const MEDIA_CATEGORY_LABELS = Object.fromEntries(
    ALL_MEDIA_TYPES.map((mt) => [mt, capitalize(getMediaDefinition(mt).terminology.entry.plural)]),
) as Record<MediaType, string>;


export const ACHIEVEMENT_CATEGORY_LABELS: Record<AchievementCategory, string> = {
    ...MEDIA_CATEGORY_LABELS,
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

    let plural = "titles";
    let singular = "title";
    const match = UNIT_RULES.find(([pattern]) => pattern.test(codeName));

    if (match) {
        [singular, plural] = match[1];
    }
    else {
        const mediaPrefix = ALL_MEDIA_TYPES.find((mt) => codeName.startsWith(`${mt}_`));
        if (mediaPrefix) {
            ({ singular, plural } = getMediaDefinition(mediaPrefix).terminology.entry);
        }
    }

    return `${formatAchievementCount(safeRemaining)} ${safeRemaining === 1 ? singular : plural}`;
};
