import {z} from "zod";
import {serverEnv} from "@/env/server";
import {getContainer} from "@/lib/server/core/container";
import {defineTask} from "@/lib/server/tasks/define-task";
import {runImageCleanupStep} from "@/lib/server/core/images/image-cleanup";


export const removeUnusedProfileImagesTask = defineTask({
    name: "remove-unused-profile-images" as const,
    visibility: "admin",
    description: "Delete profile and background image files not referenced in db",
    inputSchema: z.object({
        dryRun: z.boolean().optional().describe("Log files to delete without actually deleting"),
    }),
    handler: async (ctx, input) => {
        const { profile: profileService } = (await getContainer()).services;
        const baseUploadsLocation = serverEnv.BASE_UPLOADS_LOCATION;

        const cleanupSteps = [
            { name: "profile-covers", getDbFilenames: () => profileService.getProfileImageFilenames() },
            { name: "profile-back-covers", getDbFilenames: () => profileService.getBackgroundImageFilenames() },
        ];

        for (const step of cleanupSteps) {
            await runImageCleanupStep({
                ctx,
                label: step.name,
                dirName: step.name,
                dryRun: input.dryRun,
                baseUploadsLocation,
                getDbFilenames: step.getDbFilenames,
            });
        }
    },
});
