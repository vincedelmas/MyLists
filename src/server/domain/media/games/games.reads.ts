import {and, eq, getTableColumns, gte, inArray, isNull, lte, or, sql} from "drizzle-orm";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {getDbClient} from "@/server/database/async-storage";
import {AddedMediaDetails} from "@/shared/types/media-common.types";
import {Game} from "@/server/domain/media/games/games.types";
import {normalizeGamePlatforms} from "@/server/domain/media/games/platforms";
import {createMediaReads, queryInChunks} from "@/server/domain/media/base/media.reads";
import {games, gamesCompanies, gamesGenre, gamesPlatforms} from "@/server/database/schema";
import {gamesServerDefinition, GamesServerDefinition} from "@/server/domain/media/games/games.definition";
import {mediaCollectionArray, mediaRelationArray, namedRelationArray} from "@/server/domain/media/base/media-relations.reads";


export function createGamesReads(definition: GamesServerDefinition = gamesServerDefinition) {
    const { ingestion, attribution } = definition;

    function getMediaIdsToBeRefreshed() {
        const staleAfter = `-${ingestion.refresh.staleAfterDays} days`;

        return getDbClient()
            .select({ apiId: games.apiId })
            .from(games)
            .where(and(
                eq(games.lockStatus, false),
                lte(games.lastApiUpdate, sql`datetime('now', ${staleAfter})`),
                or(isNull(games.releaseDate), gte(games.releaseDate, sql`date('now')`)),
            ))
            .all()
            .map((r) => r.apiId);
    }

    function findAllAssociatedDetails(mediaId: number) {
        const details = getDbClient()
            .select({
                ...getTableColumns(games),
                genres: namedRelationArray(gamesGenre, games.id),
                companies: mediaRelationArray(gamesCompanies, games.id, {
                    id: gamesCompanies.id,
                    name: gamesCompanies.name,
                    developer: gamesCompanies.developer,
                    publisher: gamesCompanies.publisher,
                }, gamesCompanies.id),
                platforms: namedRelationArray(gamesPlatforms, games.id),
                collection: mediaCollectionArray(games, "games-covers"),
            })
            .from(games)
            .where(eq(games.id, mediaId))
            .get();

        if (!details) return;

        const result: Game & AddedMediaDetails = {
            ...details,
            providerData: {
                name: attribution.name,
                url: details.igdbUrl ?? "#",
                backdropUrl: details.backdropImageId
                    ? `https://images.igdb.com/igdb/image/upload/t_1080p/${details.backdropImageId}.jpg`
                    : null,
            },
        };

        return result;
    }

    const baseReads = createMediaReads(definition, { findAllAssociatedDetails });

    function getCompatiblePlatforms(mediaId: number) {
        const media = baseReads.findById(mediaId);
        if (!media) throw rpcErrors.NOT_FOUND();

        const igdbPlatforms = getDbClient()
            .select({ name: gamesPlatforms.name })
            .from(gamesPlatforms)
            .where(eq(gamesPlatforms.mediaId, mediaId))
            .all();

        return normalizeGamePlatforms(igdbPlatforms);
    }

    function findBySteamApiIds(steamApiIds: string[]) {
        return queryInChunks(steamApiIds, (chunk) => getDbClient()
            .select({ id: games.id, steamApiId: games.steamApiId })
            .from(games)
            .where(inArray(games.steamApiId, chunk))
            .all());
    }

    return {
        ...baseReads,
        findBySteamApiIds,
        getCompatiblePlatforms,
        getMediaIdsToBeRefreshed,
        findAllAssociatedDetails,
    };
}


export type GamesReads = ReturnType<typeof createGamesReads>;
