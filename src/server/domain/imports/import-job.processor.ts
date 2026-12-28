import {logger} from "@/server/core/logger";
import type {ImportMediaType} from "@/shared/utils/enums";
import * as importReads from "@/server/domain/imports/import.reads";
import type {MediaMatcher} from "@/server/domain/imports/media.matcher";
import {getImportMatcher} from "@/server/domain/imports/import.matchers";
import * as importMutations from "@/server/domain/imports/import.mutations";
import {ProviderRequestError} from "@/server/api-providers/api/provider-error";


export type ImportMatcherRegistry = {
    get(mediaType: ImportMediaType): MediaMatcher;
};


const defaultMatcherRegistry: ImportMatcherRegistry = {
    get: getImportMatcher,
};


export const requeueInterruptedJobs = () => importMutations.requeueInterruptedJobs();


export const processNextJob = async (matcherRegistry: ImportMatcherRegistry = defaultMatcherRegistry) => {
    const job = importMutations.claimNextQueuedJob();
    if (!job) return null;

    try {
        const context = { jobId: job.id, userId: job.userId };
        const groups = importReads.getQueuedItemsByMediaType(job.id);

        for (const [mediaType, queuedItems] of groups) {
            const markedItems = importMutations.markItemsProcessing(job.id, queuedItems.map(item => item.id));
            const markedIds = new Set(markedItems.map(item => item.id));

            const processingItems = queuedItems.filter(item => markedIds.has(item.id));
            if (processingItems.length === 0) continue;

            const matcher = matcherRegistry.get(mediaType);
            for await (const outcomes of matcher.match(context, processingItems)) {
                importMutations.applyItemOutcomes(job.id, outcomes);
            }
        }

        const finalizedJob = importMutations.finalizeProcessingJob(job.id);
        if (!finalizedJob) {
            throw new Error(`Import job ${job.id} could not be finalized because it still has unfinished items`);
        }

        return finalizedJob;
    }
    catch (error) {
        if (error instanceof ProviderRequestError && error.details.kind !== "item") {
            logger.warn({ jobId: job.id, ...error.details }, "Import stopped for provider error");

            const stoppedJob = error.details.kind === "access"
                ? importMutations.markProcessingJobFailed(job.id, error.message)
                : importMutations.pauseProcessingJob(job.id, error.message, error.details.retryAt!);

            if (!stoppedJob) throw error;

            return stoppedJob;
        }
        logger.error({ err: error, jobId: job.id }, "Import processing failed");

        const failedJob = importMutations.markProcessingJobFailed(
            job.id,
            "The import stopped unexpectedly. Entries already imported were kept. Please try importing the file again.",
        );

        if (!failedJob) throw error;

        return failedJob;
    }
};
