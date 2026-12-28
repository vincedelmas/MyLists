import {lazy} from "@/server/core/lazy";
import {getGBooksApi} from "@/server/api-providers/api/gbooks.api";
import {createBooksReads} from "@/server/domain/media/books/books.reads";
import {createBooksMutations} from "@/server/domain/media/books/books.mutations";
import {booksServerDefinition} from "@/server/media-definitions/books.definition";
import {createBooksStatistics} from "@/server/domain/media/books/books.statistics";
import {createGBooksBooksProvider} from "@/server/api-providers/gbooks-books.provider";
import {createMediaIngestionService} from "@/server/api-providers/media-ingestion.service";
import {createMediaMonthlyActivity} from "@/server/domain/media/base/base.monthly-activity";
import {createBooksAchievementCatalog} from "@/server/domain/media/books/books.achievements";


export function createBooksModule() {
    const definition = booksServerDefinition;
    const reads = createBooksReads(definition);
    const mutations = createBooksMutations(reads, definition);
    const getExternalProvider = lazy(() => createGBooksBooksProvider(getGBooksApi()));
    const getIngestionService = lazy(() => createMediaIngestionService({ reads, mutations, provider: getExternalProvider() }));

    return {
        reads,
        mutations,
        getExternalProvider,
        getIngestionService,
        mediaType: definition.identity.mediaType,
        statistics: createBooksStatistics(definition),
        achievements: createBooksAchievementCatalog(definition),
        monthlyActivity: createMediaMonthlyActivity({ definition, reads }),
    };
}
