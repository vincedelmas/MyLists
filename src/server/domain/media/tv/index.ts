import {createTvService} from "@/server/domain/media/tv/tv.service";
import {createTvRepository} from "@/server/domain/media/tv/tv.repository";
import {createTvAchievementCatalog} from "@/server/domain/media/tv/tv.achievements";
import type {AnimeServerDefinition, SeriesServerDefinition} from "@/server/media-definitions/tv.definition";
import {createTvStatistics} from "@/server/domain/media/tv/tv.statistics";
import {createMediaMonthlyActivity} from "@/server/domain/media/base/base.monthly-activity";


export function createTvModule<TDefinition extends AnimeServerDefinition | SeriesServerDefinition>(definition: TDefinition) {
    const repository = createTvRepository(definition);

    return {
        repository,
        statistics: createTvStatistics(definition),
        service: createTvService(repository, definition),
        achievements: createTvAchievementCatalog(definition),
        monthlyActivity: createMediaMonthlyActivity({ definition, repository }),
        mediaType: definition.identity.mediaType as TDefinition["identity"]["mediaType"],
    };
}


export * from "./tv.service";
export * from "./tv.repository";
export * from "./tv.statistics";
export * from "@/shared/media-definitions/tv.definition";
