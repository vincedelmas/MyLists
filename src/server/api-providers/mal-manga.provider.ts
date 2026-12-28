import {MalApi} from "@/server/api-providers/api";
import {ExternalMediaProvider} from "@/server/api-providers/interfaces.types";
import {ProviderRequestError} from "@/server/api-providers/api/provider-error";
import {UpsertMangaWithDetails} from "@/server/domain/media/manga/manga.types";
import type {MangaReads} from "@/server/domain/media/manga/manga.reads";
import type {MangaMutations} from "@/server/domain/media/manga/manga.mutations";
import {mangaServerDefinition} from "@/server/media-definitions/manga.definition";
import {malTransformer} from "@/server/api-providers/transformers/mal.transformer";
import {createMediaIngestionService} from "@/server/api-providers/media-ingestion.service";


export const createMalMangaProvider = (mal: MalApi): ExternalMediaProvider<UpsertMangaWithDetails> => {
    const transformOptions = {
        ...mangaServerDefinition.identity,
        maxAuthors: mangaServerDefinition.ingestion.limits.authors,
    };

    return {
        async search(query, page = 1) {
            const raw = await mal.searchManga(query, page);
            return malTransformer.transformSearchResults(raw, transformOptions);
        },

        async getDetails(apiId) {
            const raw = await mal.getMangaDetails(Number(apiId));
            return malTransformer.transformDetailsResults(raw, transformOptions);
        },
    };
};


export const createMangaIngestionService = (
    reads: MangaReads,
    mutations: MangaMutations,
    provider: ExternalMediaProvider<UpsertMangaWithDetails>,
) => {
    return createMediaIngestionService({
        reads,
        mutations,
        provider,
        refreshCandidates: {
            getCandidateApiIds: () => reads.getMediaIdsToBeRefreshed(),
        },
        refreshPolicy: {
            shouldAbortBulkRefresh: (reason) => {
                if (!(reason instanceof ProviderRequestError)) return false;

                const { statusCode } = reason.details;
                return statusCode === 401 || statusCode === 403 || statusCode === 429 || (statusCode >= 500 && statusCode < 600);
            },
        },
    });
};
