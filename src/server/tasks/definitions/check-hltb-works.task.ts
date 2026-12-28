import {defineTask} from "@/server/tasks/define-task";
import {getHltbApi} from "@/server/api-providers/api/hltb.api";


export const checkHltbWorksTask = defineTask({
    name: "check-hltb-works" as const,
    description: "Verify HLTB API integration is working",
    handler: async (ctx) => {
        const hltbClient = getHltbApi();

        const hltbData = await hltbClient.search("Halo 3");

        ctx.metric("game_name", hltbData.name);
        ctx.metric("story", hltbData.mainStory ?? "null");
        ctx.metric("extra", hltbData.mainExtra ?? "null");
        ctx.metric("completionist", hltbData.completionist ?? "null");

        if (hltbData.mainStory === null && hltbData.mainExtra === null && hltbData.completionist === null) {
            ctx.error("HLTB API returned all metrics as null. API has changed.", { payload: hltbData });
            throw new Error("API health check failed: Missing duration metrics.");
        }

        ctx.info("HLTB Integration is healthy.");
    },
});
