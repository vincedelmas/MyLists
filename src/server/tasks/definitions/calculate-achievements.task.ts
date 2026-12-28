import * as z from "zod";
import {defineTask} from "@/server/tasks/define-task";
import {AchievementCategory} from "@/shared/utils/enums";
import {getCacheManager} from "@/server/core/cache/cache-manager";
import {getPlatformStatsCacheKey} from "@/server/core/cache/cache-keys";
import * as achievementService from "@/server/domain/achievements/achievements.service";
import * as achievementMutations from "@/server/domain/achievements/achievements.mutations";


export const calculateAchievementsTask = defineTask({
    name: "calculate-achievements" as const,
    description: "Calculate achievements and rarity for all users",
    inputSchema: z.object({
        categories: z.array(z.enum(AchievementCategory)).optional().describe("Categories to calculate (all if omitted)"),
    }),
    handler: async (ctx, input) => {
        await ctx.step("seed-achievements", async () => {
            const seededCount = achievementService.seedAllAchievements();
            ctx.metric("achievements.seeded", seededCount);
        });

        const categoriesToProcess = input.categories && input.categories.length > 0
            ? input.categories
            : achievementService.getAllCatalogCategories();

        for (const category of categoriesToProcess) {
            await ctx.step(`calculate-${category}`, async () => {
                const { processed, total } = achievementService.calculateCategory(category);
                ctx.metric(`${category}.total`, total);
                ctx.metric(`${category}.processed`, processed);
            });
        }

        await ctx.step("calculate-rarity", async () => {
            achievementMutations.calculateAllAchievementsRarity();
            await getCacheManager().del(getPlatformStatsCacheKey("overview"));
        });
    },
});
