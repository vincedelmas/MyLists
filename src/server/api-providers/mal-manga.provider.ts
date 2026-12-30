import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import type {MalApi} from "@/server/api-providers/api/mal.api";
import type {MangaReads} from "@/server/domain/media/manga/manga.reads";
import {coercedPositiveIntFieldSchema} from "@/shared/schemas/common.schema";
import {ExternalMediaProvider} from "@/server/api-providers/interfaces.types";
import {ProviderRequestError} from "@/server/api-providers/api/provider-error";
import {UpsertMangaWithDetails} from "@/server/domain/media/manga/manga.types";
import type {MangaMutations} from "@/server/domain/media/manga/manga.mutations";
import {mangaServerDefinition} from "@/server/domain/media/manga/manga.definition";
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
            const parsedId = coercedPositiveIntFieldSchema.safeParse(apiId);
            if (!parsedId.success) throw rpcErrors.BAD_REQUEST({ message: "Invalid external manga ID." });

            const raw = await mal.getMangaDetails(parsedId.data);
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
        getRefreshCandidates: () => reads.getMediaIdsToBeRefreshed(),
        refreshPolicy: {
            shouldAbortBulkRefresh: (reason) => reason instanceof ProviderRequestError && reason.details.kind !== "item",
        },
    });
};
