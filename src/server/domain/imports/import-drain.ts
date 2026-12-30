import {ImportJobStatus} from "@/shared/utils/enums";
import {processNextJob} from "@/server/domain/imports/import-job.processor";


export const drainImportJobs = async (runNextJob: () => ReturnType<typeof processNextJob> = () => processNextJob()) => {
    let failedJobs = 0;
    let processedJobs = 0;
    const userIds = new Set<number>();

    while (true) {
        const job = await runNextJob();
        if (!job) break;
        userIds.add(job.userId);

        if (job.status === ImportJobStatus.FAILED) failedJobs += 1;
        else processedJobs += 1; // Paused attempts can have added entries and also need statistics recomputed.
    }

    return { failedJobs, processedJobs, userIds: [...userIds] };
};
