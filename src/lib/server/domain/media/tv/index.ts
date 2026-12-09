import {createTvService} from "@/lib/server/domain/media/tv/tv.service";
import {createTvRepository} from "@/lib/server/domain/media/tv/tv.repository";
import {createTvAchievementCatalog} from "@/lib/server/domain/media/tv/tv.achievements";
import type {AnimeServerDefinition, SeriesServerDefinition} from "@/lib/media-definitions/tv/tv.definition.server";
import {createTvStatistics} from "@/lib/server/domain/media/tv/tv.statistics";
import {createMediaMonthlyActivity} from "@/lib/server/domain/media/base/base.monthly-activity";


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
export * from "@/lib/media-definitions/tv/tv.definition";
