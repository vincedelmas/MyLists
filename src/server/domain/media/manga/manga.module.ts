import {lazy} from "@/server/core/lazy";
import {getMalApi} from "@/server/api-providers/api/mal.api";
import {createMangaReads} from "@/server/domain/media/manga/manga.reads";
import {createMangaMutations} from "@/server/domain/media/manga/manga.mutations";
import {mangaServerDefinition} from "@/server/media-definitions/manga.definition";
import {createMangaStatistics} from "@/server/domain/media/manga/manga.statistics";
import {createMediaMonthlyActivity} from "@/server/domain/media/base/base.monthly-activity";
import {createMangaAchievementCatalog} from "@/server/domain/media/manga/manga.achievements";
import {createMalMangaProvider, createMangaIngestionService} from "@/server/api-providers/mal-manga.provider";


export function createMangaModule() {
    const definition = mangaServerDefinition;
    const reads = createMangaReads(definition);
    const mutations = createMangaMutations(reads, definition);
    const getExternalProvider = lazy(() => createMalMangaProvider(getMalApi()));
    const getIngestionService = lazy(() => createMangaIngestionService(reads, mutations, getExternalProvider()));

    return {
        reads,
        mutations,
        getExternalProvider,
        getIngestionService,
        mediaType: definition.identity.mediaType,
        statistics: createMangaStatistics(definition),
        achievements: createMangaAchievementCatalog(definition),
        monthlyActivity: createMediaMonthlyActivity({ definition, reads }),
    };
}
