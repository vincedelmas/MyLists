import {lazy} from "@/server/core/lazy";
import {MediaType} from "@/shared/utils/enums";
import {getMalApi} from "@/server/api-providers/api/mal.api";
import {getTmdbApi} from "@/server/api-providers/api/tmdb.api";
import {createTvReads} from "@/server/domain/media/tv/tv.reads";
import {createTvMutations} from "@/server/domain/media/tv/tv.mutations";
import {createTvStatistics} from "@/server/domain/media/tv/tv.statistics";
import {createTvAchievementCatalog} from "@/server/domain/media/tv/tv.achievements";
import {createMediaMonthlyActivity} from "@/server/domain/media/base/base.monthly-activity";
import type {AnimeServerDefinition, SeriesServerDefinition} from "@/server/media-definitions/tv.definition";
import {createAnimeIngestionService, createSeriesIngestionService, createTmdbTvProvider} from "@/server/api-providers/tmdb-tv.provider";


export function createTvModule<TDefinition extends AnimeServerDefinition | SeriesServerDefinition>(definition: TDefinition) {
    const reads = createTvReads(definition);
    const mutations = createTvMutations(reads, definition);
    const getExternalProvider = lazy(() => createTmdbTvProvider(getTmdbApi(), definition));
    const getIngestionService = lazy(() => definition.identity.mediaType === MediaType.ANIME
        ? createAnimeIngestionService(getMalApi(), reads, mutations, getExternalProvider())
        : createSeriesIngestionService(reads, mutations, getExternalProvider()));

    return {
        reads,
        mutations,
        getExternalProvider,
        getIngestionService,
        statistics: createTvStatistics(definition),
        achievements: createTvAchievementCatalog(definition),
        monthlyActivity: createMediaMonthlyActivity({ definition, reads }),
        mediaType: definition.identity.mediaType as TDefinition["identity"]["mediaType"],
    };
}
