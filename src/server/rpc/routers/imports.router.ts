import * as z from "zod";
import {authedProcedure} from "@/server/rpc/procedures";
import {isImportJobActive} from "@/shared/utils/imports";
import {strictIdSchema} from "@/shared/schemas/common.schema";
import * as importReads from "@/server/domain/imports/import.reads";
import type {ImportItemsSelect} from "@/shared/types/imports.types";
import * as statsMutations from "@/server/domain/stats/stats.mutations";
import {getMediaModule} from "@/server/domain/media/media.registries";
import * as importMutations from "@/server/domain/imports/import.mutations";
import {getImportMatcher} from "@/server/domain/imports/import.matchers";
import type {ProviderSearchResult} from "@/shared/types/provider.types";
import {ApiProviderType, ImportItemStatus, type ImportMediaType, MediaType} from "@/shared/utils/enums";
import {enrichSearchResultsWithMembership, searchBooksWithLocalFallback} from "@/server/domain/search/media-search";
import {
    importJobItemsSchema,
    importUploadSchema,
    resolveImportItemSchema,
    searchImportCandidatesSchema,
} from "@/shared/schemas/imports.schema";


const serializeJob = (job: importReads.ImportJobRow, jobsAhead: number | null) => ({
    jobsAhead,
    jobId: job.id,
    error: job.error,
    source: job.source,
    status: job.status,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    totalCount: job.totalCount,
    failedCount: job.failedCount,
    skippedCount: job.skippedCount,
    existingCount: job.existingCount,
    nextAttemptAt: job.nextAttemptAt,
    completedCount: job.completedCount,
    processedCount: job.processedCount,
});


const getAllowedResolvedMediaTypes = (mediaType: ImportMediaType): readonly MediaType[] => {
    return mediaType === "tv" ? [MediaType.SERIES, MediaType.ANIME] : [mediaType];
};


export const importsRouter = {
    create: authedProcedure
        .input(importUploadSchema)
        .handler(async ({ input, context: { currentUser } }) => {
            const job = importMutations.createImportJob(currentUser.id, await input.file.text());

            return {
                jobId: job.id,
                error: job.error,
                source: job.source,
                status: job.status,
                totalCount: job.totalCount,
                failedCount: job.failedCount,
                skippedCount: job.skippedCount,
                existingCount: job.existingCount,
                completedCount: job.completedCount,
                processedCount: job.processedCount,
            };
        }),

    delete: authedProcedure
        .input(strictIdSchema)
        .handler(({ input: { id }, context: { currentUser } }) => {
            return importMutations.deleteImportJob(currentUser.id, id);
        }),

    getAll: authedProcedure.handler(({ context: { currentUser } }) => {
        const jobs = importReads.getAllUserJobs(currentUser.id);
        return jobs.map(({ job, jobsAhead }) => serializeJob(job, jobsAhead));
    }),

    getJob: authedProcedure
        .input(strictIdSchema)
        .handler(({ input: { id }, context: { currentUser } }) => {
            const { job, jobsAhead } = importReads.getImportJob(currentUser.id, id);
            return serializeJob(job, jobsAhead);
        }),

    getItems: authedProcedure
        .input(importJobItemsSchema)
        .handler(({ input: { jobId, page, perPage, filter, search }, context: { currentUser } }) => {
            return importReads.getUserJobItems(currentUser.id, jobId, { page, perPage, filter, search });
        }),

    searchCandidates: authedProcedure
        .input(searchImportCandidatesSchema)
        .handler(async ({ input: { jobId, itemId, query }, context: { currentUser }, errors }) => {
            const { item } = importReads.getUnresolvedItem(currentUser.id, jobId, itemId);

            if (!item.mediaType) {
                throw errors.BAD_REQUEST({ message: "This item has an invalid media type and cannot be searched." });
            }

            let rawResults: ProviderSearchResult[];
            const allowedTypes = getAllowedResolvedMediaTypes(item.mediaType);

            if (item.mediaType === MediaType.MOVIES) {
                rawResults = (await getMediaModule(MediaType.MOVIES).getExternalProvider().search(query, 1, {
                    mediaType: MediaType.MOVIES,
                    provider: ApiProviderType.TMDB,
                })).data;
            }
            else if (item.mediaType === MediaType.SERIES || item.mediaType === MediaType.ANIME || item.mediaType === "tv") {
                rawResults = (await getMediaModule(MediaType.SERIES).getExternalProvider().search(query, 1, {
                    mediaType: MediaType.SERIES,
                    provider: ApiProviderType.TMDB,
                })).data;
            }
            else if (item.mediaType === MediaType.BOOKS) {
                rawResults = (await searchBooksWithLocalFallback(query, 1)).data;
            }
            else {
                rawResults = (await getMediaModule(item.mediaType).getExternalProvider().search(query, 1)).data;
            }

            const candidates = rawResults.filter(c => allowedTypes.includes(c.itemType as MediaType)).slice(0, 12);
            const enriched = enrichSearchResultsWithMembership(currentUser.id, candidates);

            return enriched.map((candidate) => ({
                name: candidate.name,
                image: candidate.image,
                id: String(candidate.id),
                date: candidate.date ?? null,
                mediaType: candidate.itemType as MediaType,
                inCurrentUserList: candidate.inCurrentUserList ?? false,
            }));
        }),

    resolveItem: authedProcedure
        .input(resolveImportItemSchema)
        .handler(async ({ input: { jobId, itemId, externalApiId, resolvedMediaType }, context: { currentUser }, errors }) => {
            const { job, item } = importReads.getUnresolvedItem(currentUser.id, jobId, itemId);

            if (isImportJobActive(job.status)) {
                throw errors.BAD_REQUEST({ message: "Wait for this import to finish before matching items manually." });
            }

            if (!item.mediaType || !getAllowedResolvedMediaTypes(item.mediaType).includes(resolvedMediaType)) {
                throw errors.BAD_REQUEST({ message: "Selected match does not match this item's media type." });
            }

            const ingestionService = getMediaModule(resolvedMediaType).getIngestionService();
            const mediaId = await ingestionService.storeFromExternal(externalApiId, true);

            const matcher = getImportMatcher(item.mediaType);
            let outcome;
            try {
                outcome = await matcher.writeMatched(currentUser.id, { item: item as ImportItemsSelect, mediaId }, resolvedMediaType);
            }
            catch (error) {
                if (error instanceof z.ZodError) {
                    throw errors.BAD_REQUEST({ message: "This item has invalid imported fields and cannot be added automatically." });
                }
                throw error;
            }

            if (outcome.status !== ImportItemStatus.COMPLETED && outcome.status !== ImportItemStatus.EXISTING) {
                throw errors.BAD_REQUEST({ message: "This item could not be resolved." });
            }

            const previousStatus = item.status as typeof ImportItemStatus.SKIPPED | typeof ImportItemStatus.FAILED;
            const statusReason = outcome.status === ImportItemStatus.COMPLETED
                ? "Matched manually"
                : "Already in your list";

            const updatedJob = importMutations.commitManualItemResolution({
                statusReason,
                jobId: job.id,
                previousStatus,
                itemId: item.id,
                resolvedMediaType,
                matchedMediaId: mediaId,
                nextStatus: outcome.status,
            });

            if (!updatedJob) throw errors.BAD_REQUEST({ message: "This item was already resolved." });

            if (outcome.status === ImportItemStatus.COMPLETED) {
                statsMutations.recomputeUsersMediaStats(
                    resolvedMediaType,
                    () => getMediaModule(resolvedMediaType).statistics.computeAllUsersStats([currentUser.id]),
                );
            }

            return {
                jobId: job.id,
                itemId: item.id,
                status: outcome.status,
                matchedMediaId: mediaId,
                mediaType: resolvedMediaType,
            };
        }),
};
