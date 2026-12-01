import {z} from "zod";
import {getContainer} from "@/lib/server/core/container";
import {defineTask} from "@/lib/server/tasks/define-task";
import {IMPORT_RETENTION_DAYS} from "@/lib/utils/constants";


export const deleteOldImportsTask = defineTask({
    name: "delete-old-imports" as const,
    visibility: "admin",
    description: `Delete finished import jobs older than ${IMPORT_RETENTION_DAYS} days`,
    inputSchema: z.object({}),
    handler: async (ctx) => {
        const container = await getContainer();
        const importRepository = container.repositories.imports;

        await ctx.step("delete-old-imports", async () => {
            const deletedCount = await importRepository.deleteExpiredFinishedJobs();
            ctx.metric("imports.deleted", deletedCount);
            ctx.info(`Cleaned up ${deletedCount} expired import job${deletedCount === 1 ? "" : "s"}.`);
        });
    },
});
