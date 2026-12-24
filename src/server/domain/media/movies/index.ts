import {createMoviesService} from "@/server/domain/media/movies/movies.service";
import {createMoviesRepository} from "@/server/domain/media/movies/movies.repository";
import {moviesServerDefinition} from "@/server/media-definitions/movies.definition";
import {createMoviesAchievementCatalog} from "@/server/domain/media/movies/movies.achievements";
import {createMoviesStatistics} from "@/server/domain/media/movies/movies.statistics";
import {createMediaMonthlyActivity} from "@/server/domain/media/base/base.monthly-activity";


export function createMoviesModule() {
    const definition = moviesServerDefinition;
    const repository = createMoviesRepository(definition);

    return {
        repository,
        mediaType: definition.identity.mediaType,
        statistics: createMoviesStatistics(definition),
        service: createMoviesService(repository, definition),
        achievements: createMoviesAchievementCatalog(definition),
        monthlyActivity: createMediaMonthlyActivity({ definition, repository }),
    };
}


export * from "./movies.service";
export * from "./movies.repository";
export * from "./movies.statistics";
