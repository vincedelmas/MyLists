import * as z from "zod";
import {mediaFilterNamesSchema} from "@/shared/schemas/common.schema";
import {defineMediaDefinition} from "@/shared/media-definitions/base/media.definition";
import {ApiProviderType, MediaCategory, MediaType, Status} from "@/shared/utils/enums";
import {createCommonUpdateSchemas, scalarRatingUpdateSchema, scalarRedoUpdateSchema} from "@/shared/media-definitions/base/media-updates";
import {commonEditableFields, metadataTextSchema, metadataUrlSchema, nullableMetadataNumberSchema, metadataIntegerSchema} from "@/shared/media-definitions/base/media-metadata";


export const MOVIES_FALLBACK_DURATION = 100;

const MOVIE_STATUSES = [Status.COMPLETED, Status.PLANNED] as const;

const movieUpdatePayloadSchema = z.discriminatedUnion("type", [
    ...createCommonUpdateSchemas(MediaType.MOVIES, MOVIE_STATUSES),
    scalarRatingUpdateSchema,
    scalarRedoUpdateSchema,
]);


const movieMetadataSchema = z.strictObject({
    ...commonEditableFields,
    tagline: metadataTextSchema,
    homepage: metadataUrlSchema,
    originalName: metadataTextSchema,
    directorName: metadataTextSchema,
    budget: nullableMetadataNumberSchema,
    originalLanguage: metadataTextSchema,
    revenue: nullableMetadataNumberSchema,
    duration: metadataIntegerSchema.optional(),
});


export const moviesDefinition = defineMediaDefinition({
    continue: null,
    alwaysActive: true,
    supportsWcf: true,
    supportsTrends: true,
    releaseNotifications: true,
    redo: { verb: "Re-watched", suffix: "x" },
    metadataSchema: movieMetadataSchema,
    updatePayloadSchema: movieUpdatePayloadSchema,
    statuses: MOVIE_STATUSES,
    filters: {
        multiValueMetadata: ["actors"],
        searchableMetadata: ["actors", "directors"],
        metadata: {
            actors: mediaFilterNamesSchema,
            directors: mediaFilterNamesSchema,
            langs: mediaFilterNamesSchema,
        },
    },
    sorting: {
        default: "title_asc",
        options: [
            "title_asc",
            "title_desc",
            "rating_highest",
            "rating_lowest",
            "provider_rating_highest",
            "provider_rating_lowest",
            "release_newest",
            "release_oldest",
            "added_newest",
            "added_oldest",
            "modified_newest",
            "modified_oldest",
            "redo_highest",
        ],
        labels: {
            redo_highest: "Re-Watched",
            provider_rating_lowest: "TMDB Rating -",
            provider_rating_highest: "TMDB Rating +",
        },
    },
    identity: {
        mediaType: MediaType.MOVIES,
    },
    externalSearch: {
        provider: ApiProviderType.TMDB,
        defaultFilters: {
            provider: ApiProviderType.TMDB,
            mediaType: MediaType.MOVIES,
        },
    },
    terminology: {
        entry: {
            plural: "movies",
            singular: "movie",
        },
    },
    progress: {
        inputStep: 1,
        activitySummary: "entries",
        unit: {
            short: "views",
            plural: "viewings",
            singular: "viewing",
            long: "Times Watched",
        },
        timing: {
            kind: "media-duration",
            fallbackMinutes: MOVIES_FALLBACK_DURATION,
        },
    },
    statistics: {
        affinities: [
            { key: "directorsStats", label: "Directors", category: MediaCategory.CREATOR },
            { key: "actorsStats", label: "Actors", category: MediaCategory.ACTOR },
            { key: "genresStats", label: "Genres", category: MediaCategory.GENRE },
            { key: "langsStats", label: "Languages", category: MediaCategory.LANGUAGE },
        ],
        repeat: {
            label: "Rewatches",
            rateLabel: "Rewatch rate",
        },
        timeComparison: {
            secondaryHours: 2,
            referenceHours: 169 / 60,
            referenceLabel: "full watches of Interstellar",
            secondaryLabel: "cinema-sized popcorns, at one per two-hour film",
        },
        progress: {
            redoLabel: "movies re-watched",
            totalSpecificLabel: "Total Movies Watched",
        },
        durationDistribution: {
            unit: "m.",
            rangeMode: "integer",
            label: "Movies Duration Distribution",
        },
    },
});
