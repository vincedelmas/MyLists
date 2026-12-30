import {getDbClient} from "@/server/database/async-storage";
import {Movie} from "@/server/domain/media/movies/movies.types";
import {getTmdbBackdropUrl} from "@/server/core/images/image-url";
import {AddedMediaDetails} from "@/shared/types/media-common.types";
import {createMediaReads} from "@/server/domain/media/base/media.reads";
import {movies, moviesActors, moviesGenre} from "@/server/database/schema";
import {and, eq, getTableColumns, gte, isNull, lte, or, sql} from "drizzle-orm";
import {mediaCollectionArray, namedRelationArray} from "@/server/domain/media/base/media-relations.reads";
import {MovieServerDefinition, moviesServerDefinition} from "@/server/domain/media/movies/movies.definition";


export function createMoviesReads(definition: MovieServerDefinition = moviesServerDefinition) {
    const { ingestion, attribution } = definition;

    function getMediaIdsToBeRefreshed() {
        const staleAfter = `-${ingestion.refresh.staleAfterDays} days`;
        const releaseGrace = `-${ingestion.refresh.releaseGraceMonths} months`;

        const results = getDbClient()
            .select({ apiId: movies.apiId })
            .from(movies)
            .where(and(
                eq(movies.lockStatus, false),
                lte(movies.lastApiUpdate, sql`datetime('now', ${staleAfter})`),
                or(isNull(movies.releaseDate), gte(movies.releaseDate, sql`date('now', ${releaseGrace})`)),
            ))
            .all();

        return results.map((r) => r.apiId);
    }

    function findAllAssociatedDetails(mediaId: number) {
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

    const baseReads = createMediaReads(definition, { findAllAssociatedDetails });

    return {
        ...baseReads,
        getMediaIdsToBeRefreshed,
        findAllAssociatedDetails,
    };
}


export type MoviesReads = ReturnType<typeof createMoviesReads>;
