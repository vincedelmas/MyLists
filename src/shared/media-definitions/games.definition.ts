import * as z from "zod";
import {MAX_MEDIA_FILTER_VALUES, PLAYTIME_MAX_MINUTES} from "@/shared/utils/constants";
import {mediaFilterNamesSchema} from "@/shared/schemas/common.schema";
import {defineMediaDefinition} from "@/shared/media-definitions/base/media.definition";
import {ApiProviderType, GamesPlatformsEnum, MediaCategory, MediaType, Status, UpdateType} from "@/shared/utils/enums";
import {commonEditableFields, metadataTextSchema, nullableMetadataNumberSchema} from "@/shared/media-definitions/base/media-metadata";
import {
    achievementsUpdateSchema,
    createCommonUpdateSchemas,
    platformUpdateSchema,
    playtimeUpdateSchema,
    scalarRatingUpdateSchema,
} from "@/shared/media-definitions/base/media-updates";


const gameMetadataSchema = z.strictObject({
    ...commonEditableFields,
    gameModes: metadataTextSchema,
    gameEngine: metadataTextSchema,
    playerPerspective: metadataTextSchema,
    hltbMainTime: nullableMetadataNumberSchema,
    hltbMainAndExtraTime: nullableMetadataNumberSchema,
    hltbTotalCompleteTime: nullableMetadataNumberSchema,
});


const GAME_STATUSES = [Status.IN_PROGRESS, Status.COMPLETED, Status.ENDLESS, Status.MULTIPLAYER, Status.ON_HOLD, Status.DROPPED, Status.PLANNED] as const;

const gameUpdatePayloadSchema = z.discriminatedUnion("type", [
    ...createCommonUpdateSchemas(MediaType.GAMES, GAME_STATUSES),
    scalarRatingUpdateSchema,
    playtimeUpdateSchema,
    platformUpdateSchema,
    achievementsUpdateSchema,
]);


export const gamesDefinition = defineMediaDefinition({
    redo: null,
    alwaysActive: false,
    supportsWcf: true,
    supportsTrends: true,
    releaseNotifications: true,
    metadataSchema: gameMetadataSchema,
    updatePayloadSchema: gameUpdatePayloadSchema,
    statuses: GAME_STATUSES,
    filters: {
        personalMetadata: ["platforms"],
        searchableMetadata: ["companies"],
        multiValueMetadata: ["companies"],
        metadata: {
            companies: mediaFilterNamesSchema,
            platforms: z.array(z.enum(GamesPlatformsEnum)).max(MAX_MEDIA_FILTER_VALUES),
        },
    },
    continue: {
        getUpdate: (state: { playtime: number | null }) => {
            const value = state.playtime ?? 0;
            const nextPlaytime = Math.min(value + 60, PLAYTIME_MAX_MINUTES);
            return nextPlaytime > value ? { type: UpdateType.PLAYTIME, playtime: nextPlaytime } : null;
        },
    },
    sorting: {
        default: "playtime_highest",
        options: [
            "title_asc", "title_desc", "release_newest", "release_oldest",
            "provider_rating_highest", "provider_rating_lowest", "added_newest", "added_oldest",
            "modified_newest", "modified_oldest", "rating_highest", "rating_lowest", "playtime_highest",
            "playtime_lowest", "achievements_highest", "achievements_lowest",
        ],
        labels: {
            provider_rating_lowest: "IGDB Rating -",
            provider_rating_highest: "IGDB Rating +",
        },
    },
    identity: {
        mediaType: MediaType.GAMES,
    },
    externalSearch: {
        provider: ApiProviderType.IGDB,
    },
    terminology: {
        entry: {
            plural: "games",
            singular: "game",
        },
    },
    progress: {
        inputStep: 0.25,
        activitySummary: "count",
        unit: {
            short: "h.",
            plural: "hours",
            singular: "hour",
            long: "Hours Played",
        },
        timing: {
            kind: "stored-minutes",
            minutesPerInputUnit: 60,
        },
    },
    statistics: {
        affinities: [
            { key: "developersStats", label: "Developers", category: MediaCategory.CREATOR },
            { key: "platformsStats", label: "Platforms", category: MediaCategory.PLATFORM },
            { key: "genresStats", label: "Genres", category: MediaCategory.GENRE },
            { key: "publishersStats", label: "Publishers", category: MediaCategory.PUBLISHER },
            { key: "enginesStats", label: "Engines", category: MediaCategory.ENGINE },
            { key: "perspectivesStats", label: "Perspectives", category: MediaCategory.PERSPECTIVE },
        ],
        repeat: {
            label: "Replays",
            rateLabel: "Replay rate",
        },
        timeComparison: {
            referenceHours: 32,
            secondaryHours: 8,
            secondaryLabel: "full eight-hour gaming sessions",
            referenceLabel: "playthroughs of GTA V’s main story",
        },
        durationDistribution: {
            unit: "h",
            rangeMode: "integer",
            label: "Playthrough Duration Distribution",
        },
    },
});
