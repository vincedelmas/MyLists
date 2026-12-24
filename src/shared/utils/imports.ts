import {DEFAULT_DASH_FALLBACK} from "@/shared/utils/constants";
import {formatMinutes, formatMs} from "@/shared/utils/formatting/number";
import {ImportJobStatus, type ImportMediaType, MediaType} from "@/shared/utils/enums";


export const IMPORT_MEDIA_TYPES: readonly ImportMediaType[] = [
    MediaType.MOVIES,
    MediaType.SERIES,
    MediaType.ANIME,
    "tv",
    MediaType.GAMES,
    MediaType.BOOKS,
    MediaType.MANGA,
];


export const ACTIVE_IMPORT_JOB_STATUSES = [
    ImportJobStatus.PARSING,
    ImportJobStatus.QUEUED,
    ImportJobStatus.PROCESSING,
] as const;


export const TERMINAL_IMPORT_JOB_STATUSES = [
    ImportJobStatus.FAILED,
    ImportJobStatus.COMPLETED,
    ImportJobStatus.CANCELLED,
    ImportJobStatus.COMPLETED_WITH_ERRORS,
] as const;


const ACTIVE_JOB_STATUS_SET = new Set<string>(ACTIVE_IMPORT_JOB_STATUSES);


const SOURCE_LABELS: Record<string, string> = {
    imdb: "IMDb",
    tmdb: "TMDB",
    steam: "Steam",
    trakt: "Trakt",
    anilist: "AniList",
    grouvee: "Grouvee",
    mylists: "MyLists",
    yamtrack: "Yamtrack",
    goodreads: "Goodreads",
    letterboxd: "Letterboxd",
    storygraph: "StoryGraph",
    myanimelist: "MyAnimeList",
    howlongtobeat: "HowLongToBeat",
};


const MEDIA_TYPE_LABELS: Record<ImportMediaType, string> = {
    [MediaType.MOVIES]: "Movies",
    [MediaType.SERIES]: "Series",
    [MediaType.ANIME]: "Anime",
    tv: "TV (Auto)",
    [MediaType.GAMES]: "Games",
    [MediaType.BOOKS]: "Books",
    [MediaType.MANGA]: "Manga",
};


export const isImportJobActive = (status: string) => ACTIVE_JOB_STATUS_SET.has(status);


export const formatImportSource = (source: string) => {
    const normalized = source.trim().toLowerCase();
    if (normalized in SOURCE_LABELS) return SOURCE_LABELS[normalized];

    return source
        .trim()
        .replace(/[-_]+/g, " ")
        .replace(/\b\w/g, (char) => char.toUpperCase());
};


export const formatImportMediaType = (mediaType: string | null | undefined) => {
    if (!mediaType) return DEFAULT_DASH_FALLBACK;
    if (mediaType in MEDIA_TYPE_LABELS) return MEDIA_TYPE_LABELS[mediaType as ImportMediaType];

    return mediaType.charAt(0).toUpperCase() + mediaType.slice(1);
};


export const formatImportProcessingTime = (durationMs: number | null) => {
    if (durationMs === null) return "Not started";
    if (durationMs === 0) return "<1s";

    return formatMs(durationMs);
};


export const formatImportedPayloadSummary = (payload: Record<string, unknown>) => {
    const parts: string[] = [];

    if (typeof payload.status === "string" && payload.status) {
        parts.push(payload.status);
    }
    if (typeof payload.rating === "number") {
        parts.push(`${payload.rating}/10`);
    }
    if (payload.favorite === true) {
        parts.push("Favorite");
    }
    if (typeof payload.playtime === "number" && payload.playtime > 0) {
        parts.push(formatMinutes(payload.playtime, { compact: true }));
    }
    if (typeof payload.platform === "string" && payload.platform) {
        parts.push(payload.platform);
    }
    if (typeof payload.currentChapter === "number" && payload.currentChapter > 0) {
        parts.push(`Ch. ${payload.currentChapter}`);
    }
    if (typeof payload.actualPage === "number" && payload.actualPage > 0) {
        parts.push(`p. ${payload.actualPage}`);
    }
    if (typeof payload.firstWatchProgress === "number" && payload.firstWatchProgress > 0) {
        parts.push(`${payload.firstWatchProgress} eps`);
    }

    return parts.join(" · ");
};
