import {serverEnv} from "@/env/server";
import {MediaType, type TvMediaType} from "@/lib/utils/enums";
import {getContainer} from "@/lib/server/core/container";
import type {TmdbAdvancedSearchFilters} from "@/lib/schemas/search.schema";
import {ProviderRequestError} from "@/lib/server/api-providers/api/provider-error";
import {ApiClientConfig, createApiHttpClient} from "@/lib/server/api-providers/api/http.base";
import {classifyTmdbTvMediaType} from "@/lib/server/api-providers/transformers/tmdb.transformer";
import {
    SearchData,
    TMDB_APPENDED_TV_SEASONS,
    TmdbChangesResponse,
    TmdbMovieDetails,
    TmdbMovieSearchResponse,
    TmdbMultiSearchResponse,
    TmdbTrendingMoviesResponse,
    TmdbTrendingTvResponse,
    TmdbTvDetails,
    TmdbTvSearchResponse,
    TmdbTvSearchResult
} from "@/lib/types/provider.types";


type TmdbApiConfig = ApiClientConfig & {
    baseUrl: string;
    tvChangedIdsTtl: number;
    tvChangedIdsCacheKey: string;
};


const createConfig = (): TmdbApiConfig => ({
    resultsPerPage: 20,
    consumeKey: "tmdb-API",
    tvChangedIdsTtl: 5 * 60 * 1000,
    baseUrl: "https://api.themoviedb.org/3",
    tvChangedIdsCacheKey: "tmdb:tvChangedIds",
    throttleOptions: [{
        points: 30,
        duration: 1,
        keyPrefix: "tmdbAPI",
    }],
});


const getApiKey = () => {
    if (!serverEnv.THEMOVIEDB_API_KEY) {
        throw new ProviderRequestError("Movie, series, and anime search is unavailable because TMDB is not configured.", {
            provider: "tmdb-API", statusCode: 503, kind: "access", reason: "missingCredentials",
        });
    }
    return serverEnv.THEMOVIEDB_API_KEY;
};


export const createTmdbApi = async () => {
    const config = createConfig();
    const http = await createApiHttpClient(config);
    const resultsPerPage = config.resultsPerPage ?? 20;

    const findByImdbId = async (imdbId: string): Promise<{ movie_results: { id: number }[]; tv_results?: TmdbTvSearchResult[] }> => {
        const apiKey = getApiKey();
        const params = new URLSearchParams({ api_key: apiKey, external_source: "imdb_id" });
        const response = await http.call(`${config.baseUrl}/find/${encodeURIComponent(imdbId)}?${params.toString()}`);
        return response.json();
    };

    return {
        async search(query: string, page = 1, filters?: TmdbAdvancedSearchFilters): Promise<SearchData<TmdbMultiSearchResponse>> {
            const apiKey = getApiKey();
            const params = new URLSearchParams({ query, api_key: apiKey, page: page.toString() });

            const searchType = filters?.mediaType === MediaType.MOVIES ? "movie"
                : filters?.mediaType === MediaType.SERIES ? "tv" : "multi";

            if (filters?.releaseYear !== undefined) {
                params.set(searchType === "movie" ? "primary_release_year" : "first_air_date_year", filters.releaseYear.toString());
            }

            const response = await http.call(`${config.baseUrl}/search/${searchType}?${params.toString()}`);

            let rawData: TmdbMultiSearchResponse;
            if (searchType === "movie") {
                const data: TmdbMovieSearchResponse = await response.json();
                rawData = { ...data, results: data.results.map(item => ({ ...item, media_type: "movie" as const })) };
            }
            else if (searchType === "tv") {
                const data: TmdbTvSearchResponse = await response.json();
                rawData = { ...data, results: data.results.map(item => ({ ...item, media_type: "tv" as const })) };
            }
            else {
                rawData = await response.json();
            }

            return {
                page,
                rawData,
                resultsPerPage,
            };
        },

        async findMovieIdsByImdbId(imdbId: string): Promise<number[]> {
            const data = await findByImdbId(imdbId);
            return data.movie_results.map(movie => movie.id);
        },

        async findTvByImdbId(imdbId: string): Promise<{ id: number; mediaType: TvMediaType }[]> {
            const data = await findByImdbId(imdbId);
            return (data.tv_results ?? []).map(tv => ({
                id: tv.id,
                mediaType: classifyTmdbTvMediaType(tv),
            }));
        },

        async getMovieDetails(movieId: number): Promise<TmdbMovieDetails> {
            const apiKey = getApiKey();
            const response = await http.call(`${config.baseUrl}/movie/${movieId}?api_key=${apiKey}&append_to_response=credits`);
            return response.json();
        },

        async getTvDetails(tvId: number): Promise<TmdbTvDetails> {
            const apiKey = getApiKey();

            const appendToRes = ["credits", ...TMDB_APPENDED_TV_SEASONS].join(",");
            const response = await http.call(`${config.baseUrl}/tv/${tvId}?api_key=${apiKey}&append_to_response=${appendToRes}`);

            return response.json();
        },

        async getTvTrending(): Promise<TmdbTrendingTvResponse> {
            const apiKey = getApiKey();
            const response = await http.call(`${config.baseUrl}/trending/tv/week?api_key=${apiKey}`);
            return response.json();
        },

        async getMoviesTrending(): Promise<TmdbTrendingMoviesResponse> {
            const apiKey = getApiKey();
            const response = await http.call(`${config.baseUrl}/trending/movie/week?api_key=${apiKey}`);
            return response.json();
        },

        async getTvChangedIds() {
            const apiKey = getApiKey();
            const cacheStore = await getContainer().then((c) => c.cacheManager);

            return cacheStore.wrap<number[]>(config.tvChangedIdsCacheKey, async () => {
                let page = 1;
                let totalPages = 1;
                const changedApiIds: number[] = [];

                while (page <= Math.min(totalPages, 20)) {
                    try {
                        const response = await http.call(`${config.baseUrl}/tv/changes?api_key=${apiKey}&page=${page}`);
                        const data: TmdbChangesResponse = await response.json();

                        if (data?.results) {
                            changedApiIds.push(...data.results.map((item) => item.id))
                        }

                        totalPages = data.total_pages || 1;
                        page += 1;
                    }
                    catch (error) {
                        // Failed on 1st page -> Throw so task system log 'failure'. No cache created.
                        if (changedApiIds.length === 0) {
                            throw error;
                        }
                        // Else return what we have so task can process pages 1 to N-1.
                        break;
                    }
                }

                return changedApiIds;
            }, { ttl: config.tvChangedIdsTtl });
        },
    };
};


export type TmdbApi = Awaited<ReturnType<typeof createTmdbApi>>;
