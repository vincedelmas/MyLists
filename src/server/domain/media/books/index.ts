import {lazy} from "@/server/core/lazy";
import {getGBooksApi} from "@/server/api-providers/api";
import {createBooksService} from "@/server/domain/media/books/books.service";
import {booksServerDefinition} from "@/server/media-definitions/books.definition";
import {createBooksRepository} from "@/server/domain/media/books/books.repository";
import {createBooksStatistics} from "@/server/domain/media/books/books.statistics";
import {createGBooksBooksProvider} from "@/server/api-providers/gbooks-books.provider";
import {createMediaIngestionService} from "@/server/api-providers/media-ingestion.service";
import {createMediaMonthlyActivity} from "@/server/domain/media/base/base.monthly-activity";
import {createBooksAchievementCatalog} from "@/server/domain/media/books/books.achievements";


export function createBooksModule() {
    const definition = booksServerDefinition;
    const repository = createBooksRepository(definition);
    const getExternalProvider = lazy(() => createGBooksBooksProvider(getGBooksApi()));
    const getIngestionService = lazy(() => createMediaIngestionService({ repository, provider: getExternalProvider() }));

    return {
        repository,
        getExternalProvider,
        getIngestionService,
        mediaType: definition.identity.mediaType,
        statistics: createBooksStatistics(definition),
        service: createBooksService(repository, definition),
        achievements: createBooksAchievementCatalog(definition),
        monthlyActivity: createMediaMonthlyActivity({ definition, repository }),
    };
}


export * from "./books.service";
export * from "./books.repository";
export * from "./books.statistics";
