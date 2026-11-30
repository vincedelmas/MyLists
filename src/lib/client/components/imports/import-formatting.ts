import {formatMs} from "@/lib/utils/formatting/number";
import {DEFAULT_DASH_FALLBACK} from "@/lib/utils/constants";
import {ImportJobStatus, type ImportMediaType, MediaType} from "@/lib/utils/enums";


const ACTIVE_JOB_STATUSES = new Set<string>([
    ImportJobStatus.PARSING,
    ImportJobStatus.QUEUED,
    ImportJobStatus.PROCESSING,
]);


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


export const isImportJobActive = (status: string) => ACTIVE_JOB_STATUSES.has(status);


export const formatImportJobStatus = (status: string, nextAttemptAt?: string | null) => {
    if (status === ImportJobStatus.QUEUED && nextAttemptAt) return "Paused";

    switch (status) {
        case ImportJobStatus.PARSING:
            return "Validating";
        case ImportJobStatus.QUEUED:
            return "Queued";
        case ImportJobStatus.PROCESSING:
            return "Processing";
        case ImportJobStatus.COMPLETED:
            return "Completed";
        case ImportJobStatus.COMPLETED_WITH_ERRORS:
            return "Completed with errors";
        case ImportJobStatus.FAILED:
            return "Failed";
        case ImportJobStatus.CANCELLED:
            return "Cancelled";
        default:
            return status.replaceAll("_", " ");
    }
};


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
