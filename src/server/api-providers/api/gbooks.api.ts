import {serverEnv} from "@/server/env";
import {lazy} from "@/server/core/lazy";
import type {BookAdvancedSearchFilters} from "@/shared/schemas/search.schema";
import {ProviderRequestError} from "@/server/api-providers/api/provider-error";
import {ApiClientConfig, createApiHttpClient} from "@/server/api-providers/api/http.base";
import {GBooksDetails, GBooksSearchResults, SearchData} from "@/shared/types/provider.types";


type GBooksApiConfig = ApiClientConfig & {
    baseUrl: string;
};


const createConfig = (): GBooksApiConfig => ({
    resultsPerPage: 20,
    consumeKey: "gBooks-API",
    baseUrl: "https://www.googleapis.com/books/v1/volumes",
    throttleOptions: [{
        points: 1,
        duration: 1,
        keyPrefix: "gBooksAPI",
    }],
});


const getApiKey = () => {
    if (!serverEnv.GOOGLE_BOOKS_API_KEY) {
        throw new ProviderRequestError("Google Books is not configured. Set GOOGLE_BOOKS_API_KEY to enable external book requests.", {
            provider: "gBooks-API", statusCode: 403, kind: "access", reason: "missingApiKey",
        });
    }
    return serverEnv.GOOGLE_BOOKS_API_KEY;
};


export const createGBooksApi = () => {
    const config = createConfig();
    const http = createApiHttpClient(config);
    const resultsPerPage = config.resultsPerPage ?? 20;

    return {
        async search(query: string, page: number = 1, advancedFilters?: BookAdvancedSearchFilters): Promise<SearchData<GBooksSearchResults>> {
            const advancedQueryParts = advancedFilters
                ? [
                    toFieldQuery("intitle", query),
                    toFieldQuery("inauthor", advancedFilters.author),
                    toFieldQuery("subject", advancedFilters.subject),
                    toFieldQuery("inpublisher", advancedFilters.publisher),
                    toFieldQuery("isbn", advancedFilters.isbn?.replace(/[\s-]/g, "")),
                ].filter(Boolean)
                : [];

            const params = new URLSearchParams({
                maxResults: resultsPerPage.toString(),
                q: advancedQueryParts.join(" ") || query,
                startIndex: ((page - 1) * resultsPerPage).toString(),
            });

            if (advancedFilters?.orderBy) params.set("orderBy", advancedFilters.orderBy);
            if (advancedFilters?.printType) params.set("printType", advancedFilters.printType);
            if (advancedFilters?.language) params.set("langRestrict", advancedFilters.language);
            if (advancedFilters?.availability) params.set("filter", advancedFilters.availability);

            params.set("key", getApiKey());

            const response = await http.call(`${config.baseUrl}?${params.toString()}`);
            return {
                page,
                resultsPerPage,
                rawData: await response.json(),
            };
        },

        async getBooksDetails(bookApiId: string): Promise<GBooksDetails> {
            const url = new URL(`${config.baseUrl}/${bookApiId}`);

            url.searchParams.set("key", getApiKey());

            const response = await http.call(url.toString());
            return response.json();
        },
    };
};


const toFieldQuery = (field: string, value?: string) => {
    const newValue = value?.replace(/["\\]/g, " ").replace(/\s+/g, " ").trim();
    if (!newValue) return undefined;
    return newValue.includes(" ") ? `${field}:"${newValue}"` : `${field}:${newValue}`;
};


export const getGBooksApi = lazy(createGBooksApi);


export type GBooksApi = ReturnType<typeof createGBooksApi>;
