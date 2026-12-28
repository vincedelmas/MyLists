import {spawnSync} from "node:child_process";
import {closeSync, openSync, realpathSync} from "node:fs";


export const runImportDrainCommand = async (databaseUrl: string) => {
    const lockFd = openSync(`${realpathSync(databaseUrl)}.import.lock`, "a", 0o600);

    try {
        // flock operates on duplicate of open file desc.
        // Lock held by lockFd after flock exits until we close it or process dies.
        const lock = spawnSync("flock", ["--exclusive", "--nonblock", "--conflict-exit-code", "75", "3"], {
            stdio: ["ignore", "ignore", "pipe", lockFd],
        });

        if (lock.error) throw new Error("Could not run flock. Install util-linux to process imports.", { cause: lock.error });
        if (lock.status === 75) return { processedJobs: 0, failedJobs: 0, userIds: [] };
        if (lock.status !== 0) throw new Error(`Could not lock the import queue: ${lock.stderr?.toString().trim()}`);

        const [importProcessor, {drainImportJobs}, achievementsService, {logger}] = await Promise.all([
            import("@/server/domain/imports/import-job.processor"),
            import("@/server/domain/imports/import-drain"),
            import("@/server/domain/achievements/achievements.service"),
            import("@/server/core/logger"),
        ]);

        // Exclusive ownership proves that no previous processor is still running
        importProcessor.requeueInterruptedJobs();
        const result = await drainImportJobs();

        logger.info({ processedJobs: result.processedJobs, failedJobs: result.failedJobs }, "Import drain finished");

        if (result.processedJobs > 0 || result.failedJobs > 0) {
            logger.info("Recomputing user stats after import drain");
            const {runTask} = await import("@/server/tasks/task-runner");
            await runTask({
                triggeredBy: "cron/cli",
                taskName: "compute-users-stats",
                input: { userIds: result.userIds },
            });

            if (result.userIds.length > 0) {
                logger.info({ userCount: result.userIds.length }, "Evaluating user achievements after import drain");
                for (const userId of result.userIds) {
                    await achievementsService.evaluateUserAll(userId);
                }
            }
        }

        return result;
    }
    finally {
        closeSync(lockFd);
    }
};
