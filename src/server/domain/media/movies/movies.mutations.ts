import {and, eq, lte, sql} from "drizzle-orm";
import {Status, UpdateType} from "@/shared/utils/enums";
import {getDbClient} from "@/server/database/async-storage";
import {LogPayload} from "@/shared/types/user-updates.types";
import {RedoPayload, StatusPayload} from "@/shared/types/user-media.types";
import {movies, moviesActors, moviesGenre, moviesList} from "@/server/database/schema";
import type {MoviesReads} from "@/server/domain/media/movies/movies.reads";
import {MovieServerDefinition, moviesServerDefinition} from "@/server/media-definitions/movies.definition";
import {Movie, MoviesList, UpdateMovieWithDetails, UpsertMovieWithDetails} from "@/server/domain/media/movies/movies.types";
import {
    createMediaMutations,
    insertMediaRelations,
    replaceMediaRelations,
    updateMediaRecord,
    upsertMediaRecord,
} from "@/server/domain/media/base/media.mutations";


export function createMoviesMutations(
    reads: Pick<MoviesReads, "findById" | "findUserMedia">,
    definition: MovieServerDefinition = moviesServerDefinition,
) {
    const { ingestion } = definition;

    function lockOldMovies() {
        const lockAfter = `-${ingestion.refresh.lockAfterMonths} months`;

        return getDbClient()
            .update(movies)
            .set({ lockStatus: true })
            .where(and(eq(movies.lockStatus, false), lte(movies.releaseDate, sql`date('now', ${lockAfter})`)))
            .run()
            .changes;
    }

    function insertUserMedia(userId: number, media: Movie, newStatus: Status) {
        const newTotal = (newStatus === Status.COMPLETED) ? 1 : 0;

        const [newMedia] = getDbClient()
            .insert(moviesList)
            .values({
                userId,
                total: newTotal,
                status: newStatus,
                mediaId: media.id,
            })
            .returning()
            .all();

        return newMedia;
    }

    function storeMediaWithDetails({ mediaData, actorsData, genresData }: UpsertMovieWithDetails) {
        const tx = getDbClient();
        const mediaId = upsertMediaRecord(tx, movies, mediaData);

        insertMediaRelations(tx, moviesActors, mediaId, actorsData);
        insertMediaRelations(tx, moviesGenre, mediaId, genresData);

        return mediaId;
    }

    function updateMediaWithDetails({ mediaData, actorsData, genresData }: UpdateMovieWithDetails) {
        const tx = getDbClient();
        const media = updateMediaRecord(tx, movies, mediaData);
        if (!media) return false;

        replaceMediaRelations(tx, moviesActors, media.id, actorsData);
        replaceMediaRelations(tx, moviesGenre, media.id, genresData);

        return true;
    }

    function updateStatusHandler(currentState: MoviesList, payload: StatusPayload, _media: Movie): [MoviesList, LogPayload] {
        const newState = { ...currentState, status: payload.status };
        const logPayload = { oldValue: currentState.status, newValue: payload.status };

        newState.redo = 0;
        newState.total = payload.status === Status.COMPLETED ? 1 : 0;

        return [newState, logPayload];
    }

    function updateRedoHandler(currentState: MoviesList, payload: RedoPayload, _media: Movie): [MoviesList, LogPayload] {
        const newState = { ...currentState, redo: payload.redo };
        const logPayload = { oldValue: currentState.redo, newValue: payload.redo };

        newState.total = payload.redo + 1;

        return [newState, logPayload];
    }

    const baseMutations = createMediaMutations(definition, reads, {
        insertUserMedia,
        updateMediaWithDetails,
        handlers: {
            [UpdateType.REDO]: updateRedoHandler,
            [UpdateType.STATUS]: updateStatusHandler,
        },
    });

    return {
        ...baseMutations,
        lockOldMovies,
        storeMediaWithDetails,
        updateMediaWithDetails,
        updateStatusHandler,
        updateRedoHandler,
    };
}


export type MoviesMutations = ReturnType<typeof createMoviesMutations>;
