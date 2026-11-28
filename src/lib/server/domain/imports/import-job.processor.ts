import {logger} from "@/lib/server/core/logger";
import {AchievementCategory, type MediaType} from "@/lib/utils/enums";
import {ImportService} from "@/lib/server/domain/imports/import.service";
import type {MediaRegistry} from "@/lib/server/domain/media/media.registries";
import {ProviderRequestError} from "@/lib/server/api-providers/api/provider-error";
import type {MediaMatcher} from "@/lib/server/domain/imports/matchers/media.matcher";
import type {AchievementsService} from "@/lib/server/domain/achievements/achievements.service";


export class ImportJobProcessor {
    constructor(
        private importService: ImportService,
        private matcherRegistry: MediaRegistry<Record<MediaType, MediaMatcher>>,
        private achievementsService?: AchievementsService,
    ) {
    }

    requeueInterruptedJobs() {
        return this.importService.requeueInterruptedJobs();
    }

    async processNextJob() {
        const job = await this.importService.claimNextQueuedJob();
        if (!job) return null;

        try {
            const context = { jobId: job.id, userId: job.userId };
            const groups = await this.importService.getQueuedItemsByMediaType(job.id);

            for (const [mediaType, queuedItems] of groups) {
                const markedItems = await this.importService.markItemsProcessing(job.id, queuedItems.map(item => item.id));
                const markedIds = new Set(markedItems.map(item => item.id));

                const processingItems = queuedItems.filter(item => markedIds.has(item.id));
                if (processingItems.length === 0) continue;

                const matcher = this.matcherRegistry.get(mediaType);
                for await (const outcomes of matcher.match(context, processingItems)) {
                    await this.importService.applyItemOutcomes(job.id, outcomes);
                }
            }

            const finalizedJob = await this.importService.finalizeProcessingJob(job.id);
            if (!finalizedJob) {
                throw new Error(`Import job ${job.id} could not be finalized because it still has unfinished items`);
            }

            if (groups.size > 0) {
                this.achievementsService?.evaluateUserCategories(job.userId, [
                    ...groups.keys(),
                    AchievementCategory.GENERAL,
                    AchievementCategory.SECRETS,
                ]);
            }

            return finalizedJob;
        }
        catch (error) {
            if (error instanceof ProviderRequestError && error.details.kind !== "item") {
                logger.warn({ jobId: job.id, ...error.details }, "Import stopped for provider error");

                const stoppedJob = error.details.kind === "access"
                    ? await this.importService.markProcessingJobFailed(job.id, error.message)
                    : this.importService.pauseProcessingJob(job.id, error.message, error.details.retryAt!);

                if (!stoppedJob) throw error;

                return stoppedJob;
            }
            logger.error({ err: error, jobId: job.id }, "Import processing failed");

            const failedJob = await this.importService.markProcessingJobFailed(job.id,
                "The import stopped unexpectedly. Entries already imported were kept. Please try importing the file again.");

            if (!failedJob) throw error;

            return failedJob;
        }
    }
}
