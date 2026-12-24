import {createBooksService} from "@/server/domain/media/books/books.service";
import {createBooksRepository} from "@/server/domain/media/books/books.repository";
import {booksServerDefinition} from "@/server/media-definitions/books.definition";
import {createBooksAchievementCatalog} from "@/server/domain/media/books/books.achievements";
import {createBooksStatistics} from "@/server/domain/media/books/books.statistics";
import {createMediaMonthlyActivity} from "@/server/domain/media/base/base.monthly-activity";


export function createBooksModule() {
    const definition = booksServerDefinition;
    const repository = createBooksRepository(definition);

    return {
        repository,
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
