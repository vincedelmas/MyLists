import {getContainer} from "@/server/core/container";
import {defineTask} from "@/server/tasks/define-task";
import * as notificationMutations from "@/server/domain/notifications/notifications.mutations";
import {RELEASE_NOTIFICATION_MEDIA_TYPES} from "@/shared/media-definitions/definition.registry";


export const createMediaNotificationsTask = defineTask({
    name: "create-media-notifications" as const,
    description: "Create and send notifications for upcoming media releases",
    handler: async (ctx) => {
        const container = getContainer();
        const mediaRegistry = container.registries.mediaService;

        for (const mediaType of RELEASE_NOTIFICATION_MEDIA_TYPES) {
            await ctx.step(`process-${mediaType}`, async () => {
                const mediaService = mediaRegistry.get(mediaType);
                const allMediaToNotify = await mediaService.getUpcomingMedia(undefined, true);

                ctx.metric(`${mediaType}.found`, allMediaToNotify.length);
                if (allMediaToNotify.length === 0) {
                    ctx.info(`No upcoming ${mediaType} found to notify.`);
                    return;
                }

                notificationMutations.createMediaNotifications(mediaType, allMediaToNotify);
            })
        }
    },
});
