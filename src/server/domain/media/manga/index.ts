import {createMangaService} from "@/server/domain/media/manga/manga.service";
import {createMangaRepository} from "@/server/domain/media/manga/manga.repository";
import {mangaServerDefinition} from "@/server/media-definitions/manga.definition";
import {createMangaAchievementCatalog} from "@/server/domain/media/manga/manga.achievements";
import {createMangaStatistics} from "@/server/domain/media/manga/manga.statistics";
import {createMediaMonthlyActivity} from "@/server/domain/media/base/base.monthly-activity";


export function createMangaModule() {
    const definition = mangaServerDefinition;
    const repository = createMangaRepository(definition);

    return {
        repository,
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
