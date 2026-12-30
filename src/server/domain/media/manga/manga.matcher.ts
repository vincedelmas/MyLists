import {ApiProviderType, MediaType, Status} from "@/shared/utils/enums";
import type {MangaReads} from "@/server/domain/media/manga/manga.reads";
import type {MangaMutations} from "@/server/domain/media/manga/manga.mutations";
import type {ExternalMediaProvider} from "@/server/api-providers/interfaces.types";
import type {MediaIngestionService} from "@/server/api-providers/media-ingestion.service";
import {createMediaMatcher, filterImportCandidates} from "@/server/domain/imports/media.matcher";
import type {UpsertMangaWithDetails} from "@/server/domain/media/manga/manga.types";
import {mangaImportPayloadSchema} from "@/server/domain/imports/media-import.schemas";


export const createMangaMatcher = (
    manga: { reads: Pick<MangaReads, "findById" | "findByApiIds" | "findByNames">; mutations: Pick<MangaMutations, "bulkInsertUserMedia"> },
    mangaProvider: ExternalMediaProvider<UpsertMangaWithDetails>,
    mangaIngestion: MediaIngestionService,
) => createMediaMatcher({
    mediaLabel: "Manga",
    reads: manga.reads,
    mutations: manga.mutations,
    apiProvider: ApiProviderType.MANGA,
    resolveExternal: async (item) => {
        if (item.externalApiSource === ApiProviderType.MANGA && item.externalApiId) {
            return { mediaId: await mangaIngestion.storeFromExternal(item.externalApiId, false) };
        }

        if (!item.name) return { statusReason: "Manga API match not found" };

        const searchResults = await mangaProvider.search(item.name);
        const candidates = filterImportCandidates(searchResults.data, MediaType.MANGA, item.releaseDate, item.name);

        if (candidates.length === 0) return { statusReason: "Manga API match not found" };
        if (candidates.length > 1) return { statusReason: "Manga API match is ambiguous" };

        return { mediaId: await mangaIngestion.storeFromExternal(candidates[0].id, true) };
    },
    toRow: (userId, { item, mediaId }) => {
        const payload = mangaImportPayloadSchema.parse(item.payload);

        const media = manga.reads.findById(mediaId);
        if (!media) throw new Error(`Matched manga media ${mediaId} does not exist`);

        let total = payload.total;
        const redo = payload.status === Status.PLANNED ? 0 : (payload.redo ?? 0);
        const currentChapter = payload.currentChapter ?? (payload.status === Status.COMPLETED ? media.chapters ?? 0 : 0);

        if (total === undefined) {
            if (payload.status === Status.COMPLETED) total = (media.chapters ?? currentChapter) * (1 + redo);
            else if (payload.status === Status.PLANNED) total = 0;
            else total = currentChapter + redo * (media.chapters ?? 0);
        }

        return { userId, mediaId, ...payload, redo, total, currentChapter };
    },
});
