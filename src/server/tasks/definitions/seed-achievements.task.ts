import {defineTask} from "@/server/tasks/define-task";
import * as achievementService from "@/server/domain/achievements/achievements.service";


export const seedAchievementsTask = defineTask({
    name: "seed-achievements" as const,
    description: "Seed flat achievement definitions for all categories",
    handler: async (ctx) => {
        const seededCount = achievementService.seedAllAchievements();
        ctx.metric("achievements.seeded", seededCount);
    },
});
