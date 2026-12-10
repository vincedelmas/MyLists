import {z} from "zod";
import {serverEnv} from "@/env/server";
import {MediaType} from "@/lib/utils/enums";
import {defineTask} from "@/lib/server/tasks/define-task";
import {runImageCleanupStep} from "@/lib/server/core/images/image-cleanup";
import {MediaMaintenanceRepository} from "@/lib/server/domain/maintenance/media-maintenance.repository";


export const removeUnusedMediaCoversTask = defineTask({
    name: "remove-unused-media-covers" as const,
    visibility: "admin",
    description: "Delete cover files not referenced in db",
    inputSchema: z.object({
        dryRun: z.boolean().optional().describe("Log files to delete without actually deleting"),
        mediaTypes: z.array(z.enum(MediaType)).optional().describe("Media types to clean (all if omitted)"),
    }),
    handler: async (ctx, input) => {
        const baseUploadsLocation = serverEnv.BASE_UPLOADS_LOCATION;
        const typesToProcess = input.mediaTypes?.length ? input.mediaTypes : Object.values(MediaType);

        for (const mediaType of typesToProcess) {
            await runImageCleanupStep({
                ctx,
                label: mediaType,
                dryRun: input.dryRun,
                baseUploadsLocation,
                dirName: `${mediaType}-covers`,
                getDbFilenames: async () => [
                    ...await MediaMaintenanceRepository.getCoverFilenames(mediaType),
                    ...await MediaMaintenanceRepository.getCustomCoverFilenames(mediaType),
                ],
            });
        }
    },
});
