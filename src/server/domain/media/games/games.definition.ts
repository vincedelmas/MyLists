import {eq, inArray, ne, sql} from "drizzle-orm";
import {getDbClient} from "@/server/database/async-storage";
import {gamesDefinition} from "@/shared/media-definitions/games.definition";
import {normalizeGamePlatform} from "@/server/domain/media/games/platforms";
import {gamesImportItemSchema} from "@/server/domain/imports/media-import.schemas";
import {defineServerMediaDefinition} from "@/server/domain/media/base/media.definition";
import {ApiProviderType, GamesPlatformsEnum, MediaCategory, MediaType, Status} from "@/shared/utils/enums";
import {games, gamesCompanies, gamesGenre, gamesList, gamesPlatforms, gamesTags} from "@/server/database/schema/media/games.schema";


const tables = {
    mediaTable: games,
    listTable: gamesList,
    genreTable: gamesGenre,
    tagTable: gamesTags,
};


export const gamesServerDefinition = defineServerMediaDefinition({
    shared: gamesDefinition,
    listImport: { itemSchema: gamesImportItemSchema },
    identity: {
        mediaType: MediaType.GAMES,
        coverDirectory: "games-covers",
    },
    persistence: {
        tables,
        sortColumns: {
            playtime: gamesList.playtime,
            providerRating: games.voteAverage,
            achievements: sql`CASE
                WHEN ${gamesList.achievementsUnlocked} IS NOT NULL AND ${gamesList.achievementsTotal} > 0
                THEN CAST(${gamesList.achievementsUnlocked} AS REAL) / ${gamesList.achievementsTotal}
                ELSE NULL
            END`,
        },
        continue: {
            selectionExtras: {
                playtime: gamesList.playtime,
                hltbMainTime: games.hltbMainTime,
            },
        },
        filters: {
            platforms: {
                filterColumn: gamesList.platform,
                optionsTable: gamesList,
            },
            companies: {
                entityTable: gamesCompanies,
                filterColumn: gamesCompanies.name,
            },
        },
        popularity: {
            eligibility: sql`${games.voteCount} >= 100`,
        },
        listSelectionExtras: {
            playtime: gamesList.playtime,
            achievementsTotal: gamesList.achievementsTotal,
            achievementsUnlocked: gamesList.achievementsUnlocked,
        },
        categories: {
            [MediaCategory.PLATFORM]: {
                sourceTable: gamesPlatforms,
                nameColumn: gamesPlatforms.name,
                mediaIdColumn: gamesPlatforms.mediaId,
                getFilter: (name) => {
                    if (!Object.values<string>(GamesPlatformsEnum).includes(name)) {
                        return eq(gamesPlatforms.name, name);
                    }

                    const aliases = getDbClient()
                        .selectDistinct({ name: gamesPlatforms.name })
                        .from(gamesPlatforms).all()
                        .filter(platform => normalizeGamePlatform(platform.name) === name)
                        .map(platform => platform.name);

                    return inArray(gamesPlatforms.name, [name, ...aliases]);
                },
            },
            [MediaCategory.ENGINE]: {
                matchExact: true,
                sourceTable: games,
                mediaIdColumn: games.id,
                nameColumn: games.gameEngine,
            },
            [MediaCategory.PERSPECTIVE]: {
                matchExact: true,
                sourceTable: games,
                mediaIdColumn: games.id,
                nameColumn: games.playerPerspective,
            },
            [MediaCategory.CREATOR]: {
                matchExact: true,
                sourceTable: gamesCompanies,
                nameColumn: gamesCompanies.name,
                mediaIdColumn: gamesCompanies.mediaId,
                extraFilter: eq(gamesCompanies.developer, true),
            },
            [MediaCategory.PUBLISHER]: {
                matchExact: true,
                sourceTable: gamesCompanies,
                nameColumn: gamesCompanies.name,
                mediaIdColumn: gamesCompanies.mediaId,
                extraFilter: eq(gamesCompanies.publisher, true),
            },
        },
    },
    statistics: {
        allUsers: {
            totalSpecific: sql<number>`0`,
            timeSpent: sql<number>`COALESCE(SUM(${gamesList.playtime}), 0)`,
        },
        affinity: {
            developersStats: {
                minRatingCount: 3,
                metricIdCol: games.id,
                metricTable: gamesCompanies,
                metricNameCol: gamesCompanies.name,
                mediaLinkCol: gamesCompanies.mediaId,
                filters: [ne(gamesList.status, Status.PLANNED), eq(gamesCompanies.developer, true)],
            },
            publishersStats: {
                minRatingCount: 3,
                metricIdCol: games.id,
                metricTable: gamesCompanies,
                metricNameCol: gamesCompanies.name,
                mediaLinkCol: gamesCompanies.mediaId,
                filters: [ne(gamesList.status, Status.PLANNED), eq(gamesCompanies.publisher, true)],
            },
            platformsStats: {
                metricIdCol: games.id,
                metricTable: gamesList,
                mediaLinkCol: gamesList.mediaId,
                metricNameCol: gamesList.platform,
                filters: [ne(gamesList.status, Status.PLANNED)],
            },
            enginesStats: {
                metricTable: games,
                metricIdCol: games.id,
                metricNameCol: games.gameEngine,
                mediaLinkCol: gamesList.mediaId,
                filters: [ne(gamesList.status, Status.PLANNED)],
            },
            perspectivesStats: {
                metricTable: games,
                metricIdCol: games.id,
                mediaLinkCol: gamesList.mediaId,
                metricNameCol: games.playerPerspective,
                filters: [ne(gamesList.status, Status.PLANNED)],
            },
        },
    },
    policy: {
        editableFields: [
            "name", "gameEngine", "gameModes", "playerPerspective", "releaseDate", "synopsis",
            "hltbMainTime", "hltbMainAndExtraTime", "hltbTotalCompleteTime", "lockStatus", "imageCover",
        ],
        progressTotals: (state) => ({
            totalRedo: 0,
            totalSpecific: 0,
            timeSpent: state?.playtime ?? 0,
        }),
    },
    ingestion: {
        externalApiSource: ApiProviderType.IGDB,
        limits: {
            genres: 5,
        },
        refresh: {
            chunkSize: 500,
            staleAfterDays: 2,
        },
    },
    attribution: {
        name: "IGDB",
    },
    snapshot: {
        columns: {
            platform: "l.platform",
            playtime_minutes: "l.playtime",
            catalog_rating: "m.vote_average",
            catalog_vote_count: "m.vote_count",
            hltb_main_hours: "m.hltb_main_time",
            achievements_total: "l.achievements_total",
            achievements_unlocked: "l.achievements_unlocked",
            hltb_main_extra_hours: "m.hltb_main_and_extra_time",
            hltb_completionist_hours: "m.hltb_total_complete_time",
        },
        people: [
            { table: "games_companies", role: "developer", condition: "f.developer = 1" },
            { table: "games_companies", role: "publisher", condition: "f.publisher = 1" },
        ],
        attributes: [
            { column: "game_modes", role: "game_mode" },
            { column: "game_engine", role: "game_engine" },
            { table: "games_platforms", role: "available_platform" },
            { column: "player_perspective", role: "player_perspective" },
        ],
    },
});


export type GamesServerDefinition = typeof gamesServerDefinition;
