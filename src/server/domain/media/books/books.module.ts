import {lazy} from "@/server/core/lazy";
import {getGBooksApi} from "@/server/api-providers/api/gbooks.api";
import {createBooksReads} from "@/server/domain/media/books/books.reads";
import {createBooksMatcher} from "@/server/domain/media/books/books.matcher";
import type {AdvancedSearchFilters} from "@/shared/schemas/search.schema";
import {createBooksMutations} from "@/server/domain/media/books/books.mutations";
import {booksServerDefinition} from "@/server/domain/media/books/books.definition";
import {createBooksStatistics} from "@/server/domain/media/books/books.statistics";
import {createGBooksBooksProvider} from "@/server/api-providers/gbooks-books.provider";
import {createMediaIngestionService, type MediaIngestionService} from "@/server/api-providers/media-ingestion.service";
import {createMediaMonthlyActivity} from "@/server/domain/media/base/base.monthly-activity";
import {createBooksAchievementCatalog} from "@/server/domain/media/books/books.achievements";


export function createBooksModule() {
    const definition = booksServerDefinition;
    const reads = createBooksReads(definition);
    const mutations = createBooksMutations(reads, definition);

    const getExternalProvider = lazy(() => createGBooksBooksProvider(getGBooksApi()));
    const getIngestionService = lazy(() => createMediaIngestionService({ reads, mutations, provider: getExternalProvider() }));

    async function searchCatalog(query: string, page = 1, advancedFilters?: AdvancedSearchFilters) {
        const provider = getExternalProvider();
        if (advancedFilters || page !== 1) {
            return provider.search(query, page, advancedFilters);
        }

        const dbResults = reads.searchByName(query);
        const apiResults = await provider.search(query, page, advancedFilters);

        const dbApiIds = new Set(dbResults.map((result) => String(result.id)));
        return {
            hasNextPage: apiResults.hasNextPage,
            data: [...dbResults, ...apiResults.data.filter((result) => !dbApiIds.has(String(result.id)))],
        };
    }

    return {
        reads,
        mutations,
        definition,
        searchCatalog,
        getExternalProvider,
        getIngestionService,
        mediaType: definition.identity.mediaType,
        statistics: createBooksStatistics(definition),
        achievements: createBooksAchievementCatalog(definition),
        monthlyActivity: createMediaMonthlyActivity({ definition, reads }),
        createImportMatcher: (
            provider = getExternalProvider(),
            ingestion: MediaIngestionService = getIngestionService(),
        ) => createBooksMatcher({ reads, mutations }, provider, ingestion),
    };
}
