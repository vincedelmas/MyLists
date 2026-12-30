import {defineTask} from "@/server/tasks/define-task";
import {withTransaction} from "@/server/database/async-storage";
import {ALL_MEDIA_TYPES} from "@/shared/media-definitions/definition.registry";
import * as wcfMutations from "@/server/domain/which-came-first/wcf.mutations";
import * as updateHistoryMutations from "@/server/domain/tracking/update-history.mutations";
import * as mediaMaintenanceReads from "@/server/domain/maintenance/media-maintenance.reads";
import * as notificationMutations from "@/server/domain/notifications/notifications.mutations";
import * as mediaMaintenanceMutations from "@/server/domain/maintenance/media-maintenance.mutations";


export const removeAllOrphansMediaTask = defineTask({
    name: "remove-all-orphans-media" as const,
    description: "Remove media items not in any user's list and collections",
    handler: async (ctx) => {
        for (const mediaType of ALL_MEDIA_TYPES) {
            await ctx.step(`remove-${mediaType}`, async () => {
                withTransaction((_tx) => {
                    const mediaIdsToRemove = mediaMaintenanceReads.getOrphanedMediaIds(mediaType);
                    ctx.metric(`${mediaType}.removed`, mediaIdsToRemove.length);
                    if (mediaIdsToRemove.length === 0) return;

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
