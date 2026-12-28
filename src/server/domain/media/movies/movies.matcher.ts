import {ApiProviderType, MediaType, Status} from "@/shared/utils/enums";
import type {MoviesReads} from "@/server/domain/media/movies/movies.reads";
import type {MoviesMutations} from "@/server/domain/media/movies/movies.mutations";
import type {TmdbMoviesProvider} from "@/server/api-providers/tmdb-movies.provider";
import type {MediaIngestionService} from "@/server/api-providers/media-ingestion.service";
import {moviesImportPayloadSchema} from "@/server/domain/imports/media-import.schemas";
import {createMediaMatcher, filterImportCandidates, parseImportReleaseYear} from "@/server/domain/imports/media.matcher";


export const createMoviesMatcher = (
    movies: { reads: Pick<MoviesReads, "findByApiIds" | "findByNames">; mutations: Pick<MoviesMutations, "bulkInsertUserMedia"> },
    moviesProvider: Pick<TmdbMoviesProvider, "search" | "findMovieIdsByImdbId">,
    moviesIngestion: MediaIngestionService,
) => createMediaMatcher({
    mediaLabel: "Movie",
    reads: movies.reads,
    mutations: movies.mutations,
    apiProvider: ApiProviderType.TMDB,
    resolveExternal: async (item) => {
        if (item.externalApiSource === ApiProviderType.TMDB && item.externalApiId) {
            return { mediaId: await moviesIngestion.storeFromExternal(item.externalApiId, false) };
        }

        const imdbId: string | undefined = item.payload.imdbId;
        if (!imdbId && !item.name) return { statusReason: "Movie API match not found" };

        const releaseYear = parseImportReleaseYear(item.releaseDate);
        const candidateIds = imdbId
            ? await moviesProvider.findMovieIdsByImdbId(imdbId)
            : filterImportCandidates(
                (await moviesProvider.search(item.name!, 1, {
                    provider: ApiProviderType.TMDB,
                    mediaType: MediaType.MOVIES,
                    ...(releaseYear !== undefined ? { releaseYear } : {}),
                })).data,
                MediaType.MOVIES,
                item.releaseDate,
                item.name!,
            ).map(candidate => candidate.id);

        if (candidateIds.length === 0) {
            return { statusReason: imdbId ? `No TMDB movie found for IMDb ID ${imdbId}` : "Movie API match not found" };
        }

        if (candidateIds.length > 1) {
            return { statusReason: imdbId ? `Multiple TMDB movies found for IMDb ID ${imdbId}` : "Movie API match is ambiguous" };
        }

        return { mediaId: await moviesIngestion.storeFromExternal(candidateIds[0], true) };
    },
    toRow: (userId, { item, mediaId }) => {
        const { imdbId: _imdbId, ...payload } = moviesImportPayloadSchema.parse(item.payload);

        const redo = payload.status === Status.PLANNED ? 0 : (payload.redo ?? 0);
        const total = payload.total ?? (payload.status === Status.COMPLETED ? 1 + redo : 0);

        return { userId, mediaId, ...payload, redo, total };
    },
});
