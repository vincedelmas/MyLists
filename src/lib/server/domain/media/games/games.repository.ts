import {Status} from "@/lib/utils/enums";
import {GameHltbData} from "@/lib/utils/media/hltb";
import {getImageUrl} from "@/lib/server/core/images/image-url";
import {getDbClient} from "@/lib/server/database/async-storage";
import {AddedMediaDetails} from "@/lib/types/media-common.types";
import {createMediaQueries} from "@/lib/server/domain/media/base/media.queries";
import {and, eq, getTableColumns, gte, inArray, isNull, lte, or, sql} from "drizzle-orm";
import {normalizeGamePlatforms} from "@/lib/server/domain/media/games/platforms";
import {mediaRelationArray} from "@/lib/server/domain/media/base/media-relations.queries";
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
                genres: mediaRelationArray(gamesGenre, games.id, { id: gamesGenre.id, name: gamesGenre.name }, gamesGenre.id),
                companies: mediaRelationArray(gamesCompanies, games.id, {
                    id: gamesCompanies.id,
                    name: gamesCompanies.name,
                    developer: gamesCompanies.developer,
                    publisher: gamesCompanies.publisher
                }, gamesCompanies.id),
                platforms: mediaRelationArray(gamesPlatforms, games.id, { id: gamesPlatforms.id, name: gamesPlatforms.name }, gamesPlatforms.id),
                collection: sql`
                    CASE 
                        WHEN ${games.collectionId} IS NULL 
                        THEN json_array()
                        ELSE (
                            SELECT COALESCE(json_group_array(json_object(
                                'mediaId', x.id, 
                                'mediaName', x.name, 
                                'mediaCover', x.image_cover,
                                'releaseDate', x.release_date
                            )), json_array())
                            FROM (
                                SELECT
                                    g2.id,
                                    g2.name,
                                    g2.image_cover,
                                    g2.release_date
                                FROM games g2
                                WHERE g2.collection_id = ${games}.collection_id AND g2.id != ${games}.id
                                ORDER BY g2.release_date ASC, g2.id ASC
                            ) AS x
                        )
                    END
                `.mapWith(value => JSON.parse(String(value))),
            })
            .from(games)
            .where(eq(games.id, mediaId))
            .get();

        if (!details) return;

        const collection = details.collection.map((item: { mediaId: number, mediaName: string, mediaCover: string }) => ({
            ...item,
            mediaCover: getImageUrl("games-covers", item.mediaCover),
        }));

        const result: Game & AddedMediaDetails = {
            ...details,
            collection,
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
        if (companiesData && companiesData.length > 0) {
            const companiesToAdd = companiesData.map(comp => ({ mediaId, ...comp }));
            tx.insert(gamesCompanies).values(companiesToAdd).onConflictDoNothing().run();
        }
        if (platformsData && platformsData.length > 0) {
            const platformsToAdd = platformsData.map(plt => ({ mediaId, ...plt }));
            tx.insert(gamesPlatforms).values(platformsToAdd).onConflictDoNothing().run();
        }
        if (genresData && genresData.length > 0) {
            const genresToAdd = genresData.map(g => ({ mediaId, ...g }));
            tx.insert(gamesGenre).values(genresToAdd).onConflictDoNothing().run();
        }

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
        if (companiesData !== undefined) {
            tx
                .delete(gamesCompanies)
                .where(eq(gamesCompanies.mediaId, mediaId)).run();

            if (companiesData.length > 0) {
                tx
                    .insert(gamesCompanies)
                    .values(companiesData.map(comp => ({ mediaId, ...comp })))
                    .onConflictDoNothing().run();
            }
        }
        if (platformsData !== undefined) {
            tx
                .delete(gamesPlatforms)
                .where(eq(gamesPlatforms.mediaId, mediaId)).run();

            if (platformsData.length > 0) {
                tx
                    .insert(gamesPlatforms)
                    .values(platformsData.map(plt => ({ mediaId, ...plt })))
                    .onConflictDoNothing().run();
            }
        }
        if (genresData !== undefined) {
            tx
                .delete(gamesGenre)
                .where(eq(gamesGenre.mediaId, mediaId)).run();

            if (genresData.length > 0) {
                tx
                    .insert(gamesGenre)
                    .values(genresData.map(genre => ({ mediaId, ...genre })))
                    .onConflictDoNothing().run();
            }
        }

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
