import {defineTask} from "@/server/tasks/define-task";
import * as wcfMutations from "@/server/domain/which-came-first/wcf.mutations";


export const curateWCFTask = defineTask({
    name: "curate-which-came-first" as const,
    description: "Refresh the popular media pool used by Which Came First",
    handler: async (ctx) => {
        const counts = wcfMutations.curatePool();

        for (const row of counts) {
            ctx.metric(`${row.mediaType}.active`, row.count);
        }
    },
});
