import {RpcNotFoundError} from "@/shared/schemas/rpc-errors.schema";
import {withTransaction} from "@/server/database/async-storage";
import type {MediaReads} from "@/server/domain/media/base/media.reads";
import type {MediaMutations} from "@/server/domain/media/base/media.mutations";
import {
    ExternalMediaProvider,
    IngestionContext,
    MediaDetailsEnricher,
    RefreshCandidateSource,
    RefreshPolicy
} from "@/server/api-providers/interfaces.types";


export const createMediaIngestionService = <TDetails>(params: {
    refreshPolicy?: RefreshPolicy;
    provider: ExternalMediaProvider<TDetails>;
    refreshCandidates?: RefreshCandidateSource;
    enrichers?: MediaDetailsEnricher<TDetails>[];
    reads: Pick<MediaReads, "findByApiId" | "findByApiIds">;
    mutations: Pick<MediaMutations, "lockByApiId"> & {
        storeMediaWithDetails(details: NoInfer<TDetails>): number;
        updateMediaWithDetails(details: NoInfer<TDetails>): boolean;
    };
}) => {
    const { reads, mutations, provider, refreshCandidates, refreshPolicy, enrichers = [] } = params;

    async function applyEnrichers(details: TDetails, context: IngestionContext) {
        let enriched = details;

        for (const enricher of enrichers) {
            enriched = await enricher(enriched, context);
        }

        return enriched;
    }

    async function fetchAndPrepareDetails(apiId: number | string, context: IngestionContext) {
        const details = await provider.getDetails(apiId);
        return applyEnrichers(details, context);
    }

    function storeDetails(details: TDetails) {
        return withTransaction(() => mutations.storeMediaWithDetails(details));
    }

    function updateDetails(details: TDetails) {
        return withTransaction(() => mutations.updateMediaWithDetails(details));
    }

    async function storePreparedDetails(apiId: number | string, details: TDetails, context: IngestionContext) {
        const enriched = await applyEnrichers(details, context);
        const mediaId = storeDetails(enriched);
        return [String(apiId), mediaId] as const;
    }

    async function* refreshBatch(apiIds: (number | string)[]) {
        try {
            const detailsByApiId = await provider.getDetailsBatch!(apiIds);

            for (const apiId of apiIds) {
                const details = detailsByApiId.get(String(apiId));

                if (!details) {
                    yield { apiId, state: "rejected" as const, reason: new Error("Missing bulk details response") };
                    continue;
                }

                try {
                    const enriched = await applyEnrichers(details, { mode: "refresh", isBulk: true });
                    updateDetails(enriched);
                    yield { apiId, state: "fulfilled" as const, reason: undefined };
                }
                catch (reason) {
                    yield { apiId, state: "rejected" as const, reason };
                }
            }
        }
        catch (reason) {
            for (const apiId of apiIds) {
                yield { apiId, state: "rejected" as const, reason };
            }
        }
    }

    async function* refreshOneByOne(apiIds: (number | string)[]) {
        const concurrency = Math.max(1, refreshPolicy?.concurrency ?? 1);

        if (concurrency === 1 || apiIds.length <= 1) {
            for (const apiId of apiIds) {
                try {
                    const details = await fetchAndPrepareDetails(apiId, { mode: "refresh", isBulk: true });
                    updateDetails(details);
                    yield { apiId, state: "fulfilled" as const, reason: undefined };
                }
                catch (reason) {
                    if (reason instanceof RpcNotFoundError) {
                        mutations.lockByApiId(apiId);
                        continue;
                    }
                    yield { apiId, state: "rejected" as const, reason };
                    if (refreshPolicy?.shouldAbortBulkRefresh?.(reason)) {
                        return;
                    }
                }
            }
            return;
        }

        type RefreshOutcome =
            | { apiId: number | string; state: "fulfilled"; reason: undefined }
            | { apiId: number | string; state: "rejected"; reason: unknown };

        let nextIndex = 0;
        let aborted = false;

        const ready: RefreshOutcome[] = [];
        let wake: (() => void) | null = null;
        let activeWorkers = Math.min(concurrency, apiIds.length);

        const notify = () => {
            const resolve = wake;
            wake = null;
            resolve?.();
        };

        const runWorker = async () => {
            try {
                while (!aborted && nextIndex < apiIds.length) {
                    const apiId = apiIds[nextIndex++]!;
                    try {
                        const details = await fetchAndPrepareDetails(apiId, { mode: "refresh", isBulk: true });
                        if (aborted) return;
                        updateDetails(details);
                        ready.push({ apiId, state: "fulfilled", reason: undefined });
                    }
                    catch (reason) {
                        if (reason instanceof RpcNotFoundError) {
                            mutations.lockByApiId(apiId);
                            continue;
                        }
                        ready.push({ apiId, state: "rejected", reason });
                        if (refreshPolicy?.shouldAbortBulkRefresh?.(reason)) {
                            aborted = true;
                        }
                    }
                    notify();
                }
            }
            finally {
                activeWorkers -= 1;
                notify();
            }
        };

        const workers = Array.from({ length: activeWorkers }, () => runWorker());
        try {
            while (ready.length > 0 || activeWorkers > 0) {
                if (ready.length === 0) {
                    await new Promise<void>((resolve) => { wake = resolve; });
                    continue;
                }

                const outcome = ready.shift()!;
                yield outcome;

                if (outcome.state === "rejected" && refreshPolicy?.shouldAbortBulkRefresh?.(outcome.reason)) {
                    aborted = true;
                    return;
                }
            }
        }
        finally {
            aborted = true;
            await Promise.allSettled(workers);
        }
    }

    function* chunks(array: (number | string)[], chunkSize: number, limit?: number) {
        const maxItems = limit ? Math.min(limit, array.length) : array.length;

        for (let i = 0; i < maxItems; i += chunkSize) {
            yield array.slice(i, Math.min(i + chunkSize, maxItems));
        }
    }

    return {
        async storeFromExternal(apiId: number | string, checkInternalFirst: boolean = true, isBulk = false) {
            if (checkInternalFirst) {
                const existingMedia = reads.findByApiId(apiId);
                if (existingMedia) return existingMedia.id;
            }

            const details = await fetchAndPrepareDetails(apiId, { mode: "store", isBulk });
            return storeDetails(details);
        },

        async storeBatchFromExternal(apiIds: (number | string)[], checkInternalFirst: boolean = true) {
            const uniqueApiIds = [...new Map(apiIds.map((apiId) => [String(apiId), apiId])).values()];
            const mediaIdByApiId = new Map<string, number>();
            if (uniqueApiIds.length === 0) return mediaIdByApiId;

            if (checkInternalFirst) {
                const existingMedia = reads.findByApiIds(uniqueApiIds);
                for (const media of existingMedia) {
                    mediaIdByApiId.set(String(media.apiId), media.id);
                }
            }

            const missingApiIds = uniqueApiIds.filter((apiId) => !mediaIdByApiId.has(String(apiId)));
            if (missingApiIds.length === 0) return mediaIdByApiId;

            if (provider.getDetailsBatch) {
                const detailsByApiId = await provider.getDetailsBatch(missingApiIds);
                for (const apiId of missingApiIds) {
                    const details = detailsByApiId.get(String(apiId));
                    if (!details) continue;

                    const [storedApiId, mediaId] = await storePreparedDetails(apiId, details, { mode: "store", isBulk: true });
                    mediaIdByApiId.set(storedApiId, mediaId);
                }

                return mediaIdByApiId;
            }

            for (const apiId of missingApiIds) {
                const details = await fetchAndPrepareDetails(apiId, { mode: "store", isBulk: true });
                const mediaId = storeDetails(details);
                mediaIdByApiId.set(String(apiId), mediaId);
            }

            return mediaIdByApiId;
        },

        async refreshFromExternal(apiId: number | string, isBulk = false) {
            const details = await fetchAndPrepareDetails(apiId, { mode: "refresh", isBulk });
            return updateDetails(details);
        },

        async* bulkRefresh(limit?: number) {
            const apiIds = await refreshCandidates?.getCandidateApiIds() ?? [];

            const chunkSize = provider.getDetailsBatch
                ? refreshPolicy?.chunkSize ?? 100
                : apiIds.length || 1;

            for (const chunk of chunks(apiIds, chunkSize, limit)) {
                if (provider.getDetailsBatch) {
                    yield* refreshBatch(chunk);
                }
                else {
                    yield* refreshOneByOne(chunk);
                }
            }
        },
    };
};


export type MediaIngestionService = ReturnType<typeof createMediaIngestionService>;
