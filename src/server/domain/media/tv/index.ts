import {lazy} from "@/server/core/lazy";
import {MediaType} from "@/shared/utils/enums";
import {getMalApi, getTmdbApi} from "@/server/api-providers/api";
import {createTvService} from "@/server/domain/media/tv/tv.service";
import {createTvRepository} from "@/server/domain/media/tv/tv.repository";
import {createTvStatistics} from "@/server/domain/media/tv/tv.statistics";
import {createTvAchievementCatalog} from "@/server/domain/media/tv/tv.achievements";
import {createMediaMonthlyActivity} from "@/server/domain/media/base/base.monthly-activity";
import type {AnimeServerDefinition, SeriesServerDefinition} from "@/server/media-definitions/tv.definition";
import {createAnimeIngestionService, createSeriesIngestionService, createTmdbTvProvider} from "@/server/api-providers/tmdb-tv.provider";


export function createTvModule<TDefinition extends AnimeServerDefinition | SeriesServerDefinition>(definition: TDefinition) {
    const repository = createTvRepository(definition);
    const getExternalProvider = lazy(() => createTmdbTvProvider(getTmdbApi(), definition));
    const getIngestionService = lazy(() => definition.identity.mediaType === MediaType.ANIME
        ? createAnimeIngestionService(getMalApi(), repository, getExternalProvider())
        : createSeriesIngestionService(repository, getExternalProvider()));

    return {
        repository,
        getExternalProvider,
        getIngestionService,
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
