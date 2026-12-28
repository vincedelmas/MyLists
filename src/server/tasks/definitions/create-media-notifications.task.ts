import {defineTask} from "@/server/tasks/define-task";
import {getMediaModule} from "@/server/domain/media/media.registries";
import * as notificationMutations from "@/server/domain/notifications/notifications.mutations";
import {RELEASE_NOTIFICATION_MEDIA_TYPES} from "@/shared/media-definitions/definition.registry";


export const createMediaNotificationsTask = defineTask({
    name: "create-media-notifications" as const,
    description: "Create and send notifications for upcoming media releases",
    handler: async (ctx) => {
        for (const mediaType of RELEASE_NOTIFICATION_MEDIA_TYPES) {
            await ctx.step(`process-${mediaType}`, async () => {
                const allMediaToNotify = await getMediaModule(mediaType).service.getUpcomingMedia(undefined, true);

                ctx.metric(`${mediaType}.found`, allMediaToNotify.length);
                if (allMediaToNotify.length === 0) {
                    ctx.info(`No upcoming ${mediaType} found to notify.`);
                    return;
                }

                notificationMutations.createMediaNotifications(mediaType, allMediaToNotify);
            });
        }
    },
});
