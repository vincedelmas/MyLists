import {Status} from "@/lib/utils/enums";
import {getTmdbBackdropUrl} from "@/lib/server/core/images/image-url";
import {getDbClient} from "@/lib/server/database/async-storage";
import {AddedMediaDetails} from "@/lib/types/media-common.types";
import {createMediaQueries} from "@/lib/server/domain/media/base/media.queries";
import {and, eq, getTableColumns, gte, isNull, lte, or, sql} from "drizzle-orm";
import {
    insertMediaRelations,
    mediaCollectionArray,
    namedRelationArray,
    replaceMediaRelations,
} from "@/lib/server/domain/media/base/media-relations.queries";
import {movies, moviesActors, moviesGenre, moviesList} from "@/lib/server/database/schema";
import {Movie, UpdateMovieWithDetails, UpsertMovieWithDetails} from "@/lib/server/domain/media/movies/movies.types";
import {MovieServerDefinition, moviesServerDefinition} from "@/lib/media-definitions/movies/movies.definition.server";


export function createMoviesRepository(definition: MovieServerDefinition = moviesServerDefinition) {
    const { ingestion, attribution } = definition;
    const queries = createMediaQueries(definition);

    async function lockOldMovies() {
        const lockAfter = `-${ingestion.refresh.lockAfterMonths} months`;

        const [{ count }] = await getDbClient()
            .select({ count: sql<number>`count(*)` })
            .from(movies)
            .where(and(eq(movies.lockStatus, false), lte(movies.releaseDate, sql`date('now', ${lockAfter})`)));

        await getDbClient()
            .update(movies)
            .set({ lockStatus: true })
            .where(and(eq(movies.lockStatus, false), lte(movies.releaseDate, sql`date('now', ${lockAfter})`)));

        return count;
    }

    async function getMediaIdsToBeRefreshed() {
        const staleAfter = `-${ingestion.refresh.staleAfterDays} days`;
        const releaseGrace = `-${ingestion.refresh.releaseGraceMonths} months`;

        const results = await getDbClient()
            .select({ apiId: movies.apiId })
            .from(movies)
            .where(and(
                eq(movies.lockStatus, false),
                lte(movies.lastApiUpdate, sql`datetime('now', ${staleAfter})`),
                or(isNull(movies.releaseDate), gte(movies.releaseDate, sql`date('now', ${releaseGrace})`)),
            ));

        return results.map((r) => r.apiId);
    }

    function addMediaToUserList(userId: number, media: Movie, newStatus: Status) {
        const newTotal = (newStatus === Status.COMPLETED) ? 1 : 0;

        const [newMedia] = getDbClient()
            .insert(moviesList)
            .values({
                userId,
                total: newTotal,
                status: newStatus,
                mediaId: media.id,
            })
            .returning().all();

        return newMedia;
    }

    async function findAllAssociatedDetails(mediaId: number) {
        const details = getDbClient()
            .select({
                ...getTableColumns(movies),
                genres: namedRelationArray(moviesGenre, movies.id),
                actors: namedRelationArray(moviesActors, movies.id),
                collection: mediaCollectionArray(movies, "movies-covers"),
            }).from(movies)
            .where(eq(movies.id, mediaId))
            .get();

        if (!details) return;

        const result: Movie & AddedMediaDetails = {
            ...details,
            providerData: {
                name: attribution.name,
                url: `${attribution.mediaUrl}${details.apiId}`,
                backdropUrl: getTmdbBackdropUrl(details.backdropPath),
            },
        };

        return result;
    }

    function storeMediaWithDetails({ mediaData, actorsData, genresData }: UpsertMovieWithDetails) {
        const tx = getDbClient();

        const [media] = tx
            .insert(movies)
            .values({
                ...mediaData,
                lastApiUpdate: sql`datetime('now')`,
            })
            .onConflictDoUpdate({
                target: movies.apiId,
                set: { lastApiUpdate: sql`datetime('now')` },
            }).returning()
            .all();

        const mediaId = media.id;
        insertMediaRelations(tx, moviesActors, mediaId, actorsData);
        insertMediaRelations(tx, moviesGenre, mediaId, genresData);

        return mediaId;
    }

    function updateMediaWithDetails({ mediaData, actorsData, genresData }: UpdateMovieWithDetails) {
        const tx = getDbClient();

        const [media] = tx
            .update(movies)
            .set({
                ...mediaData,
                imageCover: mediaData.imageCover === "default.jpg" ? undefined : mediaData.imageCover,
                lastApiUpdate: sql`datetime('now')`,
            })
            .where(eq(movies.apiId, mediaData.apiId))
            .returning({ id: movies.id })
            .all();

        const mediaId = media.id;
        replaceMediaRelations(tx, moviesActors, mediaId, actorsData);
        replaceMediaRelations(tx, moviesGenre, mediaId, genresData);

        return true;
    }

    return {
        ...queries,
        lockOldMovies,
        addMediaToUserList,
        storeMediaWithDetails,
        updateMediaWithDetails,
        getMediaIdsToBeRefreshed,
        findAllAssociatedDetails,
    };
}


export type MoviesRepository = ReturnType<typeof createMoviesRepository>;
