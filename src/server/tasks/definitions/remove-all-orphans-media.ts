import {MediaType} from "@/shared/utils/enums";
import {getContainer} from "@/server/core/container";
import {defineTask} from "@/server/tasks/define-task";
import {withTransaction} from "@/server/database/async-storage";
import * as updateHistoryMutations from "@/server/domain/tracking/update-history.mutations";
import * as notificationMutations from "@/server/domain/notifications/notifications.mutations";
import {MediaMaintenanceRepository} from "@/server/domain/maintenance/media-maintenance.repository";


export const removeAllOrphansMediaTask = defineTask({
    name: "remove-all-orphans-media" as const,
    description: "Remove media items not in any user's list and collections",
    handler: async (ctx) => {
        const container = getContainer();
        const mediaTypes = Object.values(MediaType);

        for (const mediaType of mediaTypes) {
            await ctx.step(`remove-${mediaType}`, async () => {

                withTransaction((_tx) => {
                    const mediaIdsToRemove = MediaMaintenanceRepository.getOrphanedMediaIds(mediaType);
                    ctx.metric(`${mediaType}.removed`, mediaIdsToRemove.length);

                    // Remove in other domains
                    updateHistoryMutations.deleteMediaUpdates(mediaType, mediaIdsToRemove);
                    notificationMutations.deleteMedia(mediaType, mediaIdsToRemove);
                    container.services.whichCameFirst.deletePoolMedia(mediaType, mediaIdsToRemove);

                    // Remove main media and associated tables: actors, genres, companies, authors...
                    MediaMaintenanceRepository.removeMediaByIds(mediaType, mediaIdsToRemove);
                });
            });
        }
    },
});
