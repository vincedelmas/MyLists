import {getContainer} from "@/server/core/container";
import {defineTask} from "@/server/tasks/define-task";


export const deleteNonActivatedUsersTask = defineTask({
    name: "delete-non-activated-users" as const,
    description: "Delete user accounts never activated (> 1 week)",
    handler: async (ctx) => {
        const deletedCount = await getContainer().services.account.deleteNonActivatedOldUsers();
        ctx.metric("users.deleted", deletedCount);
        ctx.info(`Cleaned up ${deletedCount} inactive accounts.`);
    },
});
