import * as z from "zod";
import {isImportJobActive} from "@/shared/utils/imports";
import type {AppContainer} from "@/server/core/container";
import type {ImportItemsSelect} from "@/shared/types/imports.types";
import {withTransaction} from "@/server/database/async-storage";
import type {ProviderSearchResult} from "@/shared/types/provider.types";
import {ApiProviderType, ImportItemStatus, type ImportMediaType, MediaType} from "@/shared/utils/enums";
import {enrichSearchResultsWithMembership, searchBooksWithLocalFallback} from "@/server/domain/search/media-search";
import {strictIdSchema} from "@/shared/schemas/common.schema";
import {
    importJobItemsSchema,
    importUploadSchema,
    resolveImportItemSchema,
    searchImportCandidatesSchema,
} from "@/shared/schemas/imports.schema";
import {authedProcedure} from "@/server/rpc/procedures";


type Job = Awaited<ReturnType<AppContainer["services"]["imports"]["getImportJob"]>>["job"];


const serializeJob = (job: Job, jobsAhead: number | null) => ({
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
        .handler(async ({ input, context: { container, currentUser } }) => {
            const job = await container.services.imports.createImportJob(currentUser.id, await input.file.text());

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
        .handler(({ input: { id }, context: { container, currentUser } }) => {
            return container.services.imports.deleteImportJob(currentUser.id, id);
        }),

    getAll: authedProcedure.handler(async ({ context: { container, currentUser } }) => {
        const jobs = await container.services.imports.getAllUserJobs(currentUser.id);
        return jobs.map(({ job, jobsAhead }) => serializeJob(job, jobsAhead));
    }),

    getJob: authedProcedure
        .input(strictIdSchema)
        .handler(async ({ input: { id }, context: { container, currentUser } }) => {
            const { job, jobsAhead } = await container.services.imports.getImportJob(currentUser.id, id);
            return serializeJob(job, jobsAhead);
        }),

    getItems: authedProcedure
        .input(importJobItemsSchema)
        .handler(({ input: { jobId, page, perPage, filter, search }, context: { container, currentUser } }) => {
            return container.services.imports.getJobItems(currentUser.id, jobId, { page, perPage, filter, search });
        }),

    searchCandidates: authedProcedure
        .input(searchImportCandidatesSchema)
        .handler(async ({ input: { jobId, itemId, query }, context: { container, currentUser }, errors }) => {
            const { item } = await container.services.imports.getUnresolvedItem(currentUser.id, jobId, itemId);

            if (!item.mediaType) {
                throw errors.BAD_REQUEST({ message: "This item has an invalid media type and cannot be searched." });
            }

            let rawResults: ProviderSearchResult[];
            const providers = container.registries.externalProviders;
            const allowedTypes = getAllowedResolvedMediaTypes(item.mediaType);

            if (item.mediaType === MediaType.MOVIES) {
                rawResults = (await providers.get(MediaType.MOVIES).search(query, 1, {
                    mediaType: MediaType.MOVIES,
                    provider: ApiProviderType.TMDB,
                })).data;
            }
            else if (item.mediaType === MediaType.SERIES || item.mediaType === MediaType.ANIME || item.mediaType === "tv") {
                rawResults = (await providers.get(MediaType.SERIES).search(query, 1, {
                    mediaType: MediaType.SERIES,
                    provider: ApiProviderType.TMDB,
                })).data;
            }
            else if (item.mediaType === MediaType.BOOKS) {
                rawResults = (await searchBooksWithLocalFallback(container.registries, query, 1)).data;
            }
            else {
                rawResults = (await providers.get(item.mediaType).search(query, 1)).data;
            }

            const candidates = rawResults.filter(c => allowedTypes.includes(c.itemType as MediaType)).slice(0, 12);
            const enriched = await enrichSearchResultsWithMembership(container.registries.mediaService, currentUser.id, candidates);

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
        .handler(async ({ input: { jobId, itemId, externalApiId, resolvedMediaType }, context: { container, currentUser }, errors }) => {
            const { job, item } = await container.services.imports.getUnresolvedItem(currentUser.id, jobId, itemId);

            if (isImportJobActive(job.status)) {
                throw errors.BAD_REQUEST({ message: "Wait for this import to finish before matching items manually." });
            }

            if (!item.mediaType || !getAllowedResolvedMediaTypes(item.mediaType).includes(resolvedMediaType)) {
                throw errors.BAD_REQUEST({ message: "Selected match does not match this item's media type." });
            }

            const ingestionService = container.registries.ingestionServices.get(resolvedMediaType);
            const mediaId = await ingestionService.storeFromExternal(externalApiId, true);

            const matcher = container.registries.importMatcher.get(item.mediaType);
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

            const updatedJob = container.services.imports.commitManualItemResolution({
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
                const mediaStatistics = container.registries.mediaStatistics.get(resolvedMediaType);
                withTransaction(() => {
                    const userMediaStats = mediaStatistics.computeAllUsersStats([currentUser.id]);
                    container.services.stats.updateAllUsersPreComputedStats(resolvedMediaType, userMediaStats);
                });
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
