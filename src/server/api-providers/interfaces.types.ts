import type {AdvancedSearchFilters} from "@/shared/schemas/search.schema";
import {GameAdvancedSearchOptions, ProviderSearchResults, TrendsMedia} from "@/shared/types/provider.types";


export type RefreshCandidateSource = {
    getCandidateApiIds(): (number | string)[] | Promise<(number | string)[]>;
};


export type IngestionContext = {
    isBulk?: boolean;
    mode: "store" | "refresh",
}


export type RefreshPolicy = {
    chunkSize?: number;
    concurrency?: number;
    shouldAbortBulkRefresh?: (reason: unknown) => boolean;
}


export type MediaDetailsEnricher<UpsertWithDetails> = {
    (details: UpsertWithDetails, context: IngestionContext): Promise<UpsertWithDetails>;
}


export interface ExternalMediaProvider<TDetails> {
    search(query: string, page?: number, advancedFilters?: AdvancedSearchFilters): Promise<ProviderSearchResults>;

    getDetails(apiId: number | string): Promise<TDetails>;

    getTrends?(): Promise<TrendsMedia[]>;

    getChangedIds?(): Promise<(number | string)[]>;

    getAdvancedOptions?(): Promise<GameAdvancedSearchOptions>;

    getDetailsBatch?(apiIds: (number | string)[]): Promise<Map<string, TDetails>>;
}
