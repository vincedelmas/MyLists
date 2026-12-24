import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {logger} from "@/server/core/logger";
import {withTransaction} from "@/server/database/async-storage";
import {parseMyListsJson} from "@/server/domain/imports/mylists.parser";
import {ImportRepository} from "@/server/domain/imports/import.repository";
import type {AdminImportsSearch} from "@/shared/schemas/admin.schema";
import type {ImportItemsFilter} from "@/shared/schemas/imports.schema";
import {ImportItemStatus, ImportJobStatus, type ImportMediaType, type MediaType} from "@/shared/utils/enums";
import {ImportItemOutcome, ImportItemsSelect, ImportParser, ParsedImport} from "@/shared/types/imports.types";


const OUTCOME_BATCH_SIZE = 200;
const ACTIVE_IMPORT_ERROR = "You already have an import in progress. Wait for it to finish before starting another.";


export class ImportService {
    constructor(
        private repository: typeof ImportRepository,
        private parseImport: ImportParser = parseMyListsJson,
    ) {
    }

    async claimNextQueuedJob() {
        return this.repository.claimNextQueuedJob();
    }

    requeueInterruptedJobs() {
        return withTransaction(() => this.repository.requeueInterruptedJobs());
    }

    async finalizeProcessingJob(jobId: number) {
        return this.repository.finalizeProcessingJob(jobId);
    }

    async markProcessingJobFailed(jobId: number, error: string) {
        return withTransaction(() => this.repository.markProcessingJobFailed(jobId, error));
    }

    pauseProcessingJob(jobId: number, error: string, retryAt: number) {
        return withTransaction(() => this.repository.pauseProcessingJob(jobId, error, retryAt));
    }

    async markItemsProcessing(jobId: number, itemIds: number[]) {
        return this.repository.markItemsProcessing(jobId, itemIds);
    }

    async applyItemOutcomes(jobId: number, outcomes: ImportItemOutcome[]) {
        const appliedItems: { id: number; status: ImportItemStatus }[] = [];

        for (let offset = 0; offset < outcomes.length; offset += OUTCOME_BATCH_SIZE) {
            const batch = outcomes.slice(offset, offset + OUTCOME_BATCH_SIZE);
            const uniqueBatch = [...new Map(batch.map(outcome => [outcome.itemId, outcome])).values()];

            const committedItems = withTransaction(() => {
                const items = this.repository.settleProcessingItems(jobId, uniqueBatch);
                if (items.length === 0) return [];

                const delta = {
                    failedCount: 0,
                    skippedCount: 0,
                    existingCount: 0,
                    completedCount: 0,
                    processedCount: items.length,
                };

                for (const item of items) {
                    if (item.status === ImportItemStatus.FAILED) delta.failedCount++;
                    else if (item.status === ImportItemStatus.SKIPPED) delta.skippedCount++;
                    else if (item.status === ImportItemStatus.EXISTING) delta.existingCount++;
                    else if (item.status === ImportItemStatus.COMPLETED) delta.completedCount++;
                }

                const updatedJob = this.repository.incrementJobCounters(jobId, delta);
                if (!updatedJob) {
                    throw new Error(`Import job ${jobId} is no longer in processing state`);
                }

                return items;
            });

            appliedItems.push(...committedItems);
        }

        return appliedItems;
    }

    async getQueuedItemsByMediaType(jobId: number) {
        const items = await this.repository.getQueuedItemsForProcessingJob(jobId);
        const groups = new Map<ImportMediaType, ImportItemsSelect[]>();

        for (const item of items) {
            if (!item.mediaType) {
                throw new Error(`Queued import item ${item.id} has no media type`);
            }

            const group = groups.get(item.mediaType) ?? [];
            group.push(item as ImportItemsSelect);
            groups.set(item.mediaType, group);
        }

        return groups;
    }

    private async withQueuePosition(job: NonNullable<Awaited<ReturnType<typeof ImportRepository.findJobForUser>>>) {
        let jobsAhead: number | null = null;
        if (job.status === ImportJobStatus.PROCESSING) {
            jobsAhead = 0;
        }
        else if (job.status === ImportJobStatus.QUEUED && !job.nextAttemptAt) {
            jobsAhead = await this.repository.countJobsAhead(job);
        }

        return { job, jobsAhead };
    }

    async getImportJob(userId: number, jobId: number) {
        const job = await this.repository.findJobForUser(jobId, userId);
        if (!job) throw rpcErrors.NOT_FOUND();

        return this.withQueuePosition(job);
    }

    async getAllUserJobs(userId: number) {
        const jobs = await this.repository.getAllUserJobs(userId);
        return Promise.all(jobs.map(async (job) => this.withQueuePosition(job)));
    }

    async getJobItems(
        userId: number,
        jobId: number,
        options: { page?: number; perPage?: number; filter?: ImportItemsFilter; search?: string } = {},
    ) {
        const job = await this.repository.findJobForUser(jobId, userId);
        if (!job) throw rpcErrors.NOT_FOUND();

        return this.repository.getJobItems(job.id, options);
    }

    async getUnresolvedItem(userId: number, jobId: number, itemId: number) {
        const job = await this.repository.findJobForUser(jobId, userId);
        if (!job) throw rpcErrors.NOT_FOUND();

        const item = await this.repository.findItemForJob(job.id, itemId);
        if (!item) throw rpcErrors.NOT_FOUND();

        if (item.status !== ImportItemStatus.SKIPPED && item.status !== ImportItemStatus.FAILED) {
            throw rpcErrors.BAD_REQUEST({ message: "This item has already been resolved." });
        }

        return { job, item };
    }

    commitManualItemResolution(params: {
        jobId: number;
        itemId: number;
        statusReason: string;
        matchedMediaId: number;
        resolvedMediaType: MediaType;
        nextStatus: typeof ImportItemStatus.COMPLETED | typeof ImportItemStatus.EXISTING;
        previousStatus: typeof ImportItemStatus.SKIPPED | typeof ImportItemStatus.FAILED;
    }) {
        return withTransaction(() => this.repository.resolveUnresolvedItem(params));
    }

    getJobsForAdmin(search: AdminImportsSearch) {
        return this.repository.getJobsForAdmin(search);
    }

    getIssuesForAdmin(jobId: number, page?: number, perPage?: number) {
        return this.repository.getJobItems(jobId, { page, perPage, filter: "issues" });
    }

    async deleteImportJob(userId: number, jobId: number) {
        const deletedJob = await this.repository.deleteQueuedOrTerminalJob(jobId, userId);
        if (deletedJob) return deletedJob;

        const job = await this.repository.findJobForUser(jobId, userId);
        if (!job) throw rpcErrors.NOT_FOUND();

        if (job.status === ImportJobStatus.PROCESSING) {
            throw rpcErrors.BAD_REQUEST({ message: "This import has already started processing and cannot be deleted. Please wait for it to finish." });
        }

        throw rpcErrors.BAD_REQUEST({ message: "Only queued or finished import jobs can be deleted." });
    }

    async createImportJob(userId: number, contents: string) {
        const activeJob = await this.repository.findActiveJobForUser(userId);
        if (activeJob) throw rpcErrors.BAD_REQUEST({ message: ACTIVE_IMPORT_ERROR });

        let parsed: ParsedImport | string;
        try {
            parsed = this.parseImport(contents);
        }
        catch (error) {
            parsed = error instanceof Error
                ? error.message
                : "The import could not be parsed. Please re-export your list and try again.";
        }

        try {
            // Commit queued or failed job in one transaction.
            // A stopped web process must never leave user blocked by half-created job.
            return withTransaction(() => {
                const job = this.repository.createJob(userId, typeof parsed === "string" ? "mylists" : parsed.source);
                if (typeof parsed === "string") {
                    const failedJob = this.repository.markJobFailed(job.id, parsed);
                    if (!failedJob) throw new Error(`Import job ${job.id} could not be marked failed`);
                    return failedJob;
                }

                this.repository.insertParsedItems(job.id, parsed.items);
                if (parsed.failedCount === parsed.totalCount) {
                    const failedJob = this.repository.markJobFailed(job.id,
                        "All items are invalid. Review the item errors below and upload a corrected file.", parsed.totalCount);
                    if (!failedJob) throw new Error(`Import job ${job.id} could not be marked failed`);
                    return failedJob;
                }

                const skippedCount = parsed.items.filter(item => item.status === ImportItemStatus.SKIPPED).length;
                const queuedJob = this.repository.markJobQueued(job.id, parsed.totalCount, parsed.failedCount, skippedCount);
                if (!queuedJob) {
                    throw new Error(`Import job ${job.id} is no longer in parsing state`);
                }

                return queuedJob;
            });
        }
        catch (error) {
            const message = String(error instanceof Error ? error.cause ?? error : error);
            if (message.includes("ux_import_jobs_user_active") || message.includes("import_jobs.user_id")) {
                throw rpcErrors.BAD_REQUEST({ message: ACTIVE_IMPORT_ERROR });
            }

            logger.error({ err: error, userId }, "Could not save import job");
            throw rpcErrors.BAD_REQUEST({ message: "The import could not be saved. Please try again." });
        }
    }
}
