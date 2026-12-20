import * as z from "zod";
import {defineTask} from "@/lib/server/tasks/define-task";
import {flushProviderApiRedisRollups} from "@/lib/server/core/api-monitoring";


export const flushApiMonitoringTask = defineTask({
    name: "flush-api-monitoring" as const,
    description: "Flush completed provider API monitoring minute buckets from Redis into SQLite",
    inputSchema: z.object({
        olderThanSecs: z.coerce.number().int().min(30).default(90).describe("Minimum age in seconds before flushing a bucket"),
    }),
    handler: async (ctx, input) => {
        const cutoffMinuteMs = Math.floor((Date.now() - input.olderThanSecs * 1000) / 60_000) * 60_000;
        const { flushed } = await flushProviderApiRedisRollups(cutoffMinuteMs);

        ctx.metric("flushedRollups", flushed);
    },
});
