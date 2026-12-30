import * as z from "zod";
import type {EpsPerSeasonType} from "@/shared/types/media-common.types";
import {mediaFilterNamesSchema} from "@/shared/schemas/common.schema";
import {defineMediaDefinition} from "@/shared/media-definitions/base/media.definition";
import type {ContinueDefinition} from "@/shared/media-definitions/base/continue.definition";
import {ApiProviderType, MediaCategory, MediaType, Status, UpdateType} from "@/shared/utils/enums";
import {createCommonUpdateSchemas, tvProgressUpdateSchema, tvRatingUpdateSchema, tvRedoUpdateSchema} from "@/shared/media-definitions/base/media-updates";
import {commonEditableFields, metadataDateSchema, metadataIntegerSchema, metadataTextSchema, metadataUrlSchema} from "@/shared/media-definitions/base/media-metadata";


const tvMetadataSchema = z.strictObject({
    ...commonEditableFields,
    homepage: metadataUrlSchema,
    createdBy: metadataTextSchema,
    prodStatus: metadataTextSchema,
    lastAirDate: metadataDateSchema,
    originalName: metadataTextSchema,
    originCountry: metadataTextSchema,
    originalLanguage: metadataTextSchema,
    duration: metadataIntegerSchema.optional(),
});

const tvMetadataFilters = {
    actors: mediaFilterNamesSchema,
    creators: mediaFilterNamesSchema,
    networks: mediaFilterNamesSchema,
};

const TV_SEARCHABLE_METADATA = ["actors", "creators", "networks"] as const;
const TV_MULTI_VALUE_METADATA = ["actors", "creators", "networks"] as const;

const TV_STATUSES = [Status.IN_PROGRESS, Status.COMPLETED, Status.ON_HOLD, Status.RANDOM, Status.DROPPED, Status.PLANNED] as const;

const TV_SORTING = {
    default: "title_asc",
    options: [
        "title_asc", "title_desc", "release_newest", "release_oldest",
        "provider_rating_highest", "provider_rating_lowest", "added_newest", "added_oldest",
        "modified_newest", "modified_oldest", "rating_highest", "rating_lowest", "redo_highest",
    ],
    labels: {
        redo_highest: "Re-watched",
        provider_rating_lowest: "TMDB Rating -",
        provider_rating_highest: "TMDB Rating +",
    },
} as const;

const TV_PROGRESS_UNIT = {
    short: "eps",
    long: "Episodes",
    plural: "episodes",
    singular: "episode",
} as const;

const TV_STATISTICS_COMMON = {
    repeat: {
        label: "Rewatches",
        rateLabel: "Rewatch rate",
    },
    progress: {
        redoLabel: "seasons re-watched",
        totalSpecificLabel: "Total Episodes Watched",
    },
} as const;


export const tvContinueDefinition: ContinueDefinition<{
    currentSeason: number;
    currentEpisode: number;
    epsPerSeason: EpsPerSeasonType[];
}> = {
    getUpdate: (state) => {
        const seasons = [...state.epsPerSeason].sort((a, b) => a.season - b.season);
        const current = seasons.find(season => season.season === state.currentSeason);
        if (!current) return null;

        if (state.currentEpisode < current.episodes) {
            return { type: UpdateType.TV, currentEpisode: state.currentEpisode + 1 };
        }

        const nextSeason = seasons.find(season => season.season > state.currentSeason && season.episodes > 0);
        if (nextSeason) {
            return { type: UpdateType.TV, currentSeason: nextSeason.season, currentEpisode: 1 };
        }

        const lastSeason = seasons.at(-1);
        return lastSeason && state.currentSeason === lastSeason.season
            && state.currentEpisode === current.episodes && current.episodes > 0
            ? { type: UpdateType.STATUS, status: Status.COMPLETED }
            : null;
    },
};


export const ANIME_FALLBACK_DURATION = 24;
export const SERIES_FALLBACK_DURATION = 40;


const TV_REDO = { verb: "Re-watched", suffix: "x S." } as const;

const TV_EXTERNAL_SEARCH = {
    provider: ApiProviderType.TMDB,
    defaultFilters: {
        provider: ApiProviderType.TMDB,
        mediaType: MediaType.SERIES,
    },
} as const;

const createTvUpdatePayloadSchema = (mediaType: typeof MediaType.SERIES | typeof MediaType.ANIME) => z.discriminatedUnion("type", [
    ...createCommonUpdateSchemas(mediaType, TV_STATUSES),
    tvRatingUpdateSchema,
    tvRedoUpdateSchema,
    tvProgressUpdateSchema,
]);

export const animeDefinition = defineMediaDefinition({
    alwaysActive: false,
    supportsWcf: true,
    supportsTrends: false,
    releaseNotifications: true,
    redo: TV_REDO,
    continue: tvContinueDefinition,
    metadataSchema: tvMetadataSchema,
    updatePayloadSchema: createTvUpdatePayloadSchema(MediaType.ANIME),
    statuses: TV_STATUSES,
    sorting: TV_SORTING,
    externalSearch: TV_EXTERNAL_SEARCH,
    identity: { mediaType: MediaType.ANIME },
    terminology: { entry: { plural: "anime", singular: "anime" } },
    filters: {
        searchableMetadata: TV_SEARCHABLE_METADATA,
        multiValueMetadata: TV_MULTI_VALUE_METADATA,
        metadata: tvMetadataFilters,
    },
    progress: {
        inputStep: 1,
        activitySummary: "units",
        unit: TV_PROGRESS_UNIT,
        timing: { kind: "media-duration", fallbackMinutes: ANIME_FALLBACK_DURATION },
    },
    statistics: {
        ...TV_STATISTICS_COMMON,
        affinities: [
            { key: "networksStats", label: "Networks", category: MediaCategory.PLATFORM },
            { key: "genresStats", label: "Genres", category: MediaCategory.GENRE },
            { key: "actorsStats", label: "Actors", category: MediaCategory.ACTOR },
        ],
        timeComparison: {
            referenceHours: 37.5,
            secondaryHours: 1.5 / 60,
            secondaryLabel: "90-second anime opening sequences",
            referenceLabel: "complete watches of Attack on Titan",
        },
        durationDistribution: {
            unit: "h",
            rangeMode: "integer",
            label: "Anime Duration Distribution",
        },
    },
});


export const seriesDefinition = defineMediaDefinition({
    alwaysActive: true,
    supportsWcf: true,
    supportsTrends: true,
    releaseNotifications: true,
    redo: TV_REDO,
    continue: tvContinueDefinition,
    metadataSchema: tvMetadataSchema,
    updatePayloadSchema: createTvUpdatePayloadSchema(MediaType.SERIES),
    statuses: TV_STATUSES,
    sorting: TV_SORTING,
    externalSearch: TV_EXTERNAL_SEARCH,
    identity: { mediaType: MediaType.SERIES },
    terminology: { entry: { plural: "series", singular: "series" } },
    filters: {
        searchableMetadata: TV_SEARCHABLE_METADATA,
        multiValueMetadata: TV_MULTI_VALUE_METADATA,
        metadata: {
            langs: mediaFilterNamesSchema,
            countries: mediaFilterNamesSchema,
            ...tvMetadataFilters,
        },
    },
    progress: {
        inputStep: 1,
        activitySummary: "units",
        unit: TV_PROGRESS_UNIT,
        timing: { kind: "media-duration", fallbackMinutes: SERIES_FALLBACK_DURATION },
    },
    statistics: {
        ...TV_STATISTICS_COMMON,
        affinities: [
            { key: "genresStats", label: "Genres", category: MediaCategory.GENRE },
            { key: "langsStats", label: "Languages", category: MediaCategory.LANGUAGE },
            { key: "actorsStats", label: "Actors", category: MediaCategory.ACTOR },
            { key: "networksStats", label: "Networks", category: MediaCategory.PLATFORM },
        ],
        timeComparison: {
            referenceHours: 49,
            secondaryHours: 0.75,
            referenceLabel: "complete watches of Breaking Bad",
            secondaryLabel: "45-minute ‘just one more’ episodes",
        },
        durationDistribution: {
            unit: "h",
            rangeMode: "integer",
            label: "Series Duration Distribution",
        },
    },
});
