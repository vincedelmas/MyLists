import {lazy} from "@/server/core/lazy";
import {getMalApi} from "@/server/api-providers/api/mal.api";
import type {AdvancedSearchFilters} from "@/shared/schemas/search.schema";
import {createMangaReads} from "@/server/domain/media/manga/manga.reads";
import {createMangaMatcher} from "@/server/domain/media/manga/manga.matcher";
import {createMangaMutations} from "@/server/domain/media/manga/manga.mutations";
import {mangaServerDefinition} from "@/server/domain/media/manga/manga.definition";
import {createMangaStatistics} from "@/server/domain/media/manga/manga.statistics";
import type {MediaIngestionService} from "@/server/api-providers/media-ingestion.service";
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
        definition,
        getExternalProvider,
        getIngestionService,
        mediaType: definition.identity.mediaType,
        statistics: createMangaStatistics(definition),
        achievements: createMangaAchievementCatalog(definition),
        monthlyActivity: createMediaMonthlyActivity({ definition, reads }),
        searchCatalog: (query: string, page = 1, _advancedFilters?: AdvancedSearchFilters) =>
            getExternalProvider().search(query, page),
        createImportMatcher: (
            provider = getExternalProvider(),
            ingestion: MediaIngestionService = getIngestionService(),
        ) => createMangaMatcher({ reads, mutations }, provider, ingestion),
    };
}
