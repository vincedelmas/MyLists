import * as z from "zod";
import {serverEnv} from "@/server/env";
import {MediaType} from "@/shared/utils/enums";
import {defineTask} from "@/server/tasks/define-task";
import {getMediaModule} from "@/server/domain/media/media.registries";
import {runImageCleanupStep} from "@/server/core/images/image-cleanup";
import {ALL_MEDIA_TYPES} from "@/shared/media-definitions/definition.registry";
import * as mediaMaintenanceReads from "@/server/domain/maintenance/media-maintenance.reads";


export const removeUnusedMediaCoversTask = defineTask({
    name: "remove-unused-media-covers" as const,
    description: "Delete cover files not referenced in db",
    inputSchema: z.object({
        dryRun: z.boolean().optional().describe("Log files to delete without actually deleting"),
        mediaTypes: z.array(z.enum(MediaType)).optional().describe("Media types to clean (all if omitted)"),
    }),
    handler: async (ctx, input) => {
        const baseUploadsLocation = serverEnv.BASE_UPLOADS_LOCATION;
        const typesToProcess = input.mediaTypes?.length ? input.mediaTypes : ALL_MEDIA_TYPES;

        await Promise.all(typesToProcess.map(mediaType => runImageCleanupStep({
            ctx,
            label: mediaType,
            dryRun: input.dryRun,
            baseUploadsLocation,
            dirName: getMediaModule(mediaType).definition.identity.coverDirectory,
            getDbFilenames: () => [
                ...mediaMaintenanceReads.getCoverFilenames(mediaType),
                ...mediaMaintenanceReads.getCustomCoverFilenames(mediaType),
            ],
        })));
    },
});
