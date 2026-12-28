import {defineTask} from "@/server/tasks/define-task";
import {IMPORT_RETENTION_DAYS} from "@/shared/utils/constants";
import * as importMutations from "@/server/domain/imports/import.mutations";


export const deleteOldImportsTask = defineTask({
    name: "delete-old-imports" as const,
    description: `Delete finished import jobs older than ${IMPORT_RETENTION_DAYS} days`,
    handler: async (ctx) => {
        const deletedCount = importMutations.deleteExpiredFinishedJobs();
        ctx.metric("imports.deleted", deletedCount);
        ctx.info(`Cleaned up ${deletedCount} expired import job${deletedCount === 1 ? "" : "s"}.`);
    },
});
