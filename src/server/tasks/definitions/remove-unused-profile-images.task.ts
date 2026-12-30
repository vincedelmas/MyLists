import * as z from "zod";
import {serverEnv} from "@/server/env";
import {defineTask} from "@/server/tasks/define-task";
import * as profileReads from "@/server/domain/profile/profile.reads";
import {runImageCleanupStep} from "@/server/core/images/image-cleanup";


export const removeUnusedProfileImagesTask = defineTask({
    name: "remove-unused-profile-images" as const,
    description: "Delete profile and background image files not referenced in db",
    inputSchema: z.object({
        dryRun: z.boolean().optional().describe("Log files to delete without actually deleting"),
    }),
    handler: async (ctx, input) => {
        const baseUploadsLocation = serverEnv.BASE_UPLOADS_LOCATION;

        const cleanupSteps = [
            { name: "profile-covers", getDbFilenames: () => profileReads.getProfileImageFilenames() },
            { name: "profile-back-covers", getDbFilenames: () => profileReads.getBackgroundImageFilenames() },
        ];

        await Promise.all(cleanupSteps.map(step => runImageCleanupStep({
            ctx,
            label: step.name,
            dirName: step.name,
            dryRun: input.dryRun,
            baseUploadsLocation,
            getDbFilenames: step.getDbFilenames,
        })));
    },
});
