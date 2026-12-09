import {Status} from "@/lib/utils/enums";
import {GameHltbData} from "@/lib/utils/media/hltb";
import {getDbClient} from "@/lib/server/database/async-storage";
import {AddedMediaDetails} from "@/lib/types/media-common.types";
import {createMediaQueries} from "@/lib/server/domain/media/base/media.queries";
import {and, eq, getTableColumns, gte, inArray, isNull, lte, or, sql} from "drizzle-orm";
import {normalizeGamePlatforms} from "@/lib/server/domain/media/games/platforms";
import {
    insertMediaRelations,
    mediaCollectionArray,
    mediaRelationArray,
    namedRelationArray,
    replaceMediaRelations,
} from "@/lib/server/domain/media/base/media-relations.queries";
import {games, gamesCompanies, gamesGenre, gamesList, gamesPlatforms} from "@/lib/server/database/schema";
import {Game, UpdateGameWithDetails, UpsertGameWithDetails} from "@/lib/server/domain/media/games/games.types";
import {gamesServerDefinition, GamesServerDefinition} from "@/lib/media-definitions/games/games.definition.server";


export function createGamesRepository(definition: GamesServerDefinition = gamesServerDefinition) {
    const { ingestion, attribution } = definition;
    const queries = createMediaQueries(definition);

    async function getMediaIdsToBeRefreshed() {
        const staleAfter = `-${ingestion.refresh.staleAfterDays} days`;

        return getDbClient()
            .select({ apiId: games.apiId })
            .from(games)
            .where(and(
                eq(games.lockStatus, false),
                lte(games.lastApiUpdate, sql`datetime('now', ${staleAfter})`),
                or(isNull(games.releaseDate), gte(games.releaseDate, sql`date('now')`)),
            ))
            .then((res) => res.map((r) => r.apiId));
    }

    function updateHltbData(mediaId: number, data: GameHltbData) {
        getDbClient()
            .update(games)
            .set(data)
            .where(eq(games.id, mediaId)).run();
    }

    function addMediaToUserList(userId: number, media: Game, newStatus: Status) {
        const [newMedia] = getDbClient()
            .insert(gamesList)
            .values({
                userId,
                mediaId: media.id,
                status: newStatus,
                playtime: 0,
            })
            .returning().all();

        return newMedia;
    }

    async function getCompatiblePlatforms(mediaId: number) {
        // Get IGDB platforms names and normalize then considering my GameEnum

        const igdbPlatforms = await getDbClient()
            .select({ name: gamesPlatforms.name })
            .from(gamesPlatforms)
            .where(eq(gamesPlatforms.mediaId, mediaId));

        return normalizeGamePlatforms(igdbPlatforms);
    }

    async function findAllAssociatedDetails(mediaId: number) {
        const details = getDbClient()
            .select({
                ...getTableColumns(games),
                genres: namedRelationArray(gamesGenre, games.id),
                companies: mediaRelationArray(gamesCompanies, games.id, {
                    id: gamesCompanies.id,
                    name: gamesCompanies.name,
                    developer: gamesCompanies.developer,
                    publisher: gamesCompanies.publisher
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

    function storeMediaWithDetails({ mediaData, companiesData, platformsData, genresData }: UpsertGameWithDetails) {
        const tx = getDbClient();

        const [media] = tx
            .insert(games)
            .values({
                ...mediaData,
                lastApiUpdate: sql`datetime('now')`,
            })
            .onConflictDoUpdate({
                target: games.apiId,
                set: { lastApiUpdate: sql`datetime('now')` },
            })
            .returning().all();

        const mediaId = media.id;
        insertMediaRelations(tx, gamesCompanies, mediaId, companiesData);
        insertMediaRelations(tx, gamesPlatforms, mediaId, platformsData);
        insertMediaRelations(tx, gamesGenre, mediaId, genresData);

        return mediaId;
    }

    function updateMediaWithDetails({ mediaData, companiesData, platformsData, genresData }: UpdateGameWithDetails) {
        const tx = getDbClient();

        const [media] = tx
            .update(games)
            .set({
                ...mediaData,
                imageCover: mediaData.imageCover === "default.jpg" ? undefined : mediaData.imageCover,
                lastApiUpdate: sql`datetime('now')`,
            })
            .where(eq(games.apiId, mediaData.apiId))
            .returning({ id: games.id }).all()

        const mediaId = media.id;
        replaceMediaRelations(tx, gamesCompanies, mediaId, companiesData);
        replaceMediaRelations(tx, gamesPlatforms, mediaId, platformsData);
        replaceMediaRelations(tx, gamesGenre, mediaId, genresData);

        return true;
    }

    async function findBySteamApiIds(steamApiIds: string[]) {
        if (steamApiIds.length === 0) return [];
        const uniqueIds = [...new Set(steamApiIds)];
        const matches: { id: number; steamApiId: string | null }[] = [];

        for (let offset = 0; offset < uniqueIds.length; offset += 300) {
            const chunk = uniqueIds.slice(offset, offset + 300);
            const rows = getDbClient()
                .select({ id: games.id, steamApiId: games.steamApiId })
                .from(games)
                .where(inArray(games.steamApiId, chunk))
                .all();

            matches.push(...rows);
        }

        return matches;
    }

    return {
        ...queries,
        updateHltbData,
        findBySteamApiIds,
        addMediaToUserList,
        storeMediaWithDetails,
        getCompatiblePlatforms,
        updateMediaWithDetails,
        getMediaIdsToBeRefreshed,
        findAllAssociatedDetails,
    };
}


export type GamesRepository = ReturnType<typeof createGamesRepository>;
