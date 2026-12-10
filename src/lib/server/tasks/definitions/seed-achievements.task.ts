import {z} from "zod";
import {getContainer} from "@/lib/server/core/container";
import {defineTask} from "@/lib/server/tasks/define-task";


export const seedAchievementsTask = defineTask({
    name: "seed-achievements" as const,
    visibility: "admin",
    description: "Seed flat achievement definitions for all categories",
    inputSchema: z.object({}),
    handler: async (ctx) => {
        const container = await getContainer();
        const seededCount = container.services.achievements.seedAllAchievements();
        ctx.metric("achievements.seeded", seededCount);
    },
});
