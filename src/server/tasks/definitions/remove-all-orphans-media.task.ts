import {MediaType} from "@/shared/utils/enums";
import {defineTask} from "@/server/tasks/define-task";
import {withTransaction} from "@/server/database/async-storage";
import * as wcfMutations from "@/server/domain/which-came-first/wcf.mutations";
import * as updateHistoryMutations from "@/server/domain/tracking/update-history.mutations";
import * as mediaMaintenanceReads from "@/server/domain/maintenance/media-maintenance.reads";
import * as notificationMutations from "@/server/domain/notifications/notifications.mutations";
import * as mediaMaintenanceMutations from "@/server/domain/maintenance/media-maintenance.mutations";


export const removeAllOrphansMediaTask = defineTask({
    name: "remove-all-orphans-media" as const,
    description: "Remove media items not in any user's list and collections",
    handler: async (ctx) => {
        const mediaTypes = Object.values(MediaType);

        for (const mediaType of mediaTypes) {
            await ctx.step(`remove-${mediaType}`, async () => {

                withTransaction((_tx) => {
                    const mediaIdsToRemove = mediaMaintenanceReads.getOrphanedMediaIds(mediaType);
                    ctx.metric(`${mediaType}.removed`, mediaIdsToRemove.length);

                    // Remove in other domains
                    updateHistoryMutations.deleteMediaUpdates(mediaType, mediaIdsToRemove);
                    notificationMutations.deleteMedia(mediaType, mediaIdsToRemove);
                    wcfMutations.deletePoolMedia(mediaType, mediaIdsToRemove);

                    // Remove main media and associated tables: actors, genres, companies, authors...
                    mediaMaintenanceMutations.removeMediaByIds(mediaType, mediaIdsToRemove);
                });
            });
        }
    },
});
