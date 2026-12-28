import {defineTask} from "@/server/tasks/define-task";
import * as accountMutations from "@/server/domain/account/account.mutations";


export const deleteNonActivatedUsersTask = defineTask({
    name: "delete-non-activated-users" as const,
    description: "Delete user accounts never activated (> 1 week)",
    handler: async (ctx) => {
        const deletedCount = accountMutations.deleteNonActivatedOldUsers();
        ctx.metric("users.deleted", deletedCount);
        ctx.info(`Cleaned up ${deletedCount} inactive accounts.`);
    },
});
