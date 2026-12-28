import {serverEnv} from "@/server/env";
import {lazy} from "@/server/core/lazy";
import {createApiHttpClient} from "@/server/api-providers/api/http.base";
import {ProviderRequestError} from "@/server/api-providers/api/provider-error";
import type {MalAnimeSearchResponse, MalMangaDetails, MalMangaSearchResponse, SearchData} from "@/server/api-providers/api/provider.types";


const RESULTS_PER_PAGE = 20;
const MAL_SEARCH_QUERY_MAX_LENGTH = 64;


const config = {
    consumeKey: "mal-API",
    baseUrl: "https://api.myanimelist.net/v2",
    throttleOptions: [{
        points: 1,
        duration: 2,
        keyPrefix: "malAPI-paced",
    }],
};


const getRequestOptions = (): RequestInit => {
    if (!serverEnv.MAL_CLIENT_ID) {
        throw new ProviderRequestError(
            "Manga search and MyAnimeList anime genres enrichment are not available: MyAnimeList is not configured.",
            { provider: "mal-API", statusCode: 503, kind: "access", reason: "missingCredentials" },
        );
    }

    return {
        headers: {
            "X-MAL-CLIENT-ID": serverEnv.MAL_CLIENT_ID,
        },
    };
};


export const createMalApi = () => {
    const http = createApiHttpClient(config);

    return {
        async searchManga(query: string, page: number = 1): Promise<SearchData<MalMangaSearchResponse>> {
            const checkPage = Math.max(1, Math.floor(page));
            const offset = (checkPage - 1) * RESULTS_PER_PAGE;

            const params = new URLSearchParams({
                offset: offset.toString(),
                limit: RESULTS_PER_PAGE.toString(),
                fields: "id,title,main_picture,alternative_titles,start_date",
                q: query.trim().slice(0, MAL_SEARCH_QUERY_MAX_LENGTH).trimEnd(),
            });

            const response = await http.call(`${config.baseUrl}/manga?${params.toString()}`, "get", getRequestOptions());

            return {
                resultsPerPage: RESULTS_PER_PAGE,
                page: checkPage,
                rawData: await response.json(),
            };
        },

        async getMangaDetails(mangaId: number): Promise<MalMangaDetails> {
            const params = new URLSearchParams({
                fields: [
                    "id",
                    "mean",
                    "title",
                    "status",
                    "genres",
                    "end_date",
                    "synopsis",
                    "popularity",
                    "start_date",
                    "num_volumes",
                    "num_chapters",
                    "main_picture",
                    "serialization",
                    "num_scoring_users",
                    "alternative_titles",
                    "authors{first_name,last_name}",
                ].join(",")
            });

            const response = await http.call(`${config.baseUrl}/manga/${mangaId}?${params.toString()}`, "get", getRequestOptions());
            return response.json();
        },

        async searchAnimeGenres(animeName: string): Promise<MalAnimeSearchResponse> {
            const params = new URLSearchParams({
                limit: "5",
                fields: "id,title,alternative_titles,start_date,genres",
                q: animeName.trim().slice(0, MAL_SEARCH_QUERY_MAX_LENGTH).trimEnd(),
            });

            const response = await http.call(`${config.baseUrl}/anime?${params.toString()}`, "get", getRequestOptions());
            return response.json();
        },
    };
};


export const getMalApi = lazy(createMalApi);


export type MalApi = ReturnType<typeof createMalApi>;
