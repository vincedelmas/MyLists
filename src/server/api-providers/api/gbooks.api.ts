import {serverEnv} from "@/server/env";
import {lazy} from "@/server/core/lazy";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {createApiHttpClient} from "@/server/api-providers/api/http.base";
import type {BookAdvancedSearchFilters} from "@/shared/schemas/search.schema";
import {ProviderRequestError} from "@/server/api-providers/api/provider-error";
import type {GBooksDetails, GBooksSearchResults, SearchData} from "@/server/api-providers/api/provider.types";


const RESULTS_PER_PAGE = 20;

const config = {
    consumeKey: "gBooks-API",
    baseUrl: "https://www.googleapis.com/books/v1/volumes",
    throttleOptions: [{
        points: 1,
        duration: 1,
        keyPrefix: "gBooksAPI",
    }],
};


const getApiKey = () => {
    if (!serverEnv.GOOGLE_BOOKS_API_KEY) {
        throw new ProviderRequestError("Google Books is not configured. Set GOOGLE_BOOKS_API_KEY to enable external book requests.", {
            provider: "gBooks-API", statusCode: 403, kind: "access", reason: "missingApiKey",
        });
    }
    return serverEnv.GOOGLE_BOOKS_API_KEY;
};


export const createGBooksApi = () => {
    const http = createApiHttpClient(config);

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
                maxResults: RESULTS_PER_PAGE.toString(),
                q: advancedQueryParts.join(" ") || query,
                startIndex: ((page - 1) * RESULTS_PER_PAGE).toString(),
            });

            if (advancedFilters?.orderBy) params.set("orderBy", advancedFilters.orderBy);
            if (advancedFilters?.printType) params.set("printType", advancedFilters.printType);
            if (advancedFilters?.language) params.set("langRestrict", advancedFilters.language);
            if (advancedFilters?.availability) params.set("filter", advancedFilters.availability);

            params.set("key", getApiKey());

            const response = await http.call(`${config.baseUrl}?${params.toString()}`);
            return {
                page,
                rawData: await response.json(),
                resultsPerPage: RESULTS_PER_PAGE,
            };
        },

        async getBooksDetails(bookApiId: string): Promise<GBooksDetails> {
            if (!/^[A-Za-z0-9_-]{1,64}$/.test(bookApiId)) {
                throw rpcErrors.BAD_REQUEST({ message: "Invalid Google Books ID." });
            }

            const url = new URL(`${config.baseUrl}/${encodeURIComponent(bookApiId)}`);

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
