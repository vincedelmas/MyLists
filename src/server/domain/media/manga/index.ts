import {lazy} from "@/server/core/lazy";
import {getMalApi} from "@/server/api-providers/api";
import {createMangaService} from "@/server/domain/media/manga/manga.service";
import {mangaServerDefinition} from "@/server/media-definitions/manga.definition";
import {createMangaRepository} from "@/server/domain/media/manga/manga.repository";
import {createMangaStatistics} from "@/server/domain/media/manga/manga.statistics";
import {createMediaMonthlyActivity} from "@/server/domain/media/base/base.monthly-activity";
import {createMangaAchievementCatalog} from "@/server/domain/media/manga/manga.achievements";
import {createMalMangaProvider, createMangaIngestionService} from "@/server/api-providers/mal-manga.provider";


export function createMangaModule() {
    const definition = mangaServerDefinition;
    const repository = createMangaRepository(definition);
    const getExternalProvider = lazy(() => createMalMangaProvider(getMalApi()));
    const getIngestionService = lazy(() => createMangaIngestionService(repository, getExternalProvider()));

    return {
        repository,
        getExternalProvider,
        getIngestionService,
        mediaType: definition.identity.mediaType,
        statistics: createMangaStatistics(definition),
        service: createMangaService(repository, definition),
        achievements: createMangaAchievementCatalog(definition),
        monthlyActivity: createMediaMonthlyActivity({ definition, repository }),
    };
}


export * from "./manga.service";
export * from "./manga.repository";
export * from "./manga.statistics";
