import path from "node:path";
import {existsSync} from "node:fs";
import {readdir, stat, unlink} from "node:fs/promises";
import type {TaskContext} from "@/lib/server/tasks/task-context";


const IMAGE_CLEANUP_GRACE_MS = 24 * 60 * 60 * 1000;


export const getUnusedImageFiles = async (dirPath: string, getDbFilenames: () => Promise<string[]>) => {
    // Uploads use fresh filenames and write file before saving database ref

    const modifiedBefore = Date.now() - IMAGE_CLEANUP_GRACE_MS;

    const filesOnDisk = await readdir(dirPath);
    const dbFilenames = await getDbFilenames();

    const unusedFiles: string[] = [];
    const dbSetFilenames = new Set(dbFilenames);

    for (const filename of filesOnDisk) {
        if (filename === "default.jpg" || dbSetFilenames.has(filename)) {
            continue;
        }

        try {
            const file = await stat(path.join(dirPath, filename));
            if (file.isFile() && file.mtimeMs < modifiedBefore) {
                unusedFiles.push(filename);
            }
        }
        catch (error) {
            // Another cleanup may have removed file since dir snapshot
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        }
    }

    return {
        unusedFiles,
        onDiskCount: filesOnDisk.length,
        referencedCount: dbFilenames.length,
    };
};


export const runImageCleanupStep = async ({
    ctx,
    label,
    dirName,
    dryRun,
    baseUploadsLocation,
    getDbFilenames,
}: {
    ctx: TaskContext;
    label: string;
    dirName: string;
    dryRun?: boolean;
    baseUploadsLocation: string;
    getDbFilenames: () => Promise<string[]>;
}) => {
    await ctx.step(`cleanup-${label}`, async () => {
        const dirPath = path.isAbsolute(baseUploadsLocation)
            ? path.join(baseUploadsLocation, dirName)
            : path.join(process.cwd(), baseUploadsLocation, dirName);

        if (!existsSync(dirPath)) {
            ctx.warn(`Directory not found for ${label}`, { path: dirPath });
            ctx.metric(`${label}.status`, "dir_missing");
            return;
        }

        const { onDiskCount, referencedCount, unusedFiles } = await getUnusedImageFiles(dirPath, getDbFilenames);

        ctx.metric(`${label}.on_disk`, onDiskCount);
        ctx.metric(`${label}.in_db`, referencedCount);
        ctx.metric(`${label}.unused_found`, unusedFiles.length);
        if (unusedFiles.length === 0) return;

        if (dryRun) {
            ctx.info(`Dry run: would delete ${unusedFiles.length} files for ${label}`);
            ctx.metric(`${label}.dry_run_pending`, unusedFiles.length);
            return;
        }

        let deletedCount = 0;
        for (const file of unusedFiles) {
            try {
                await unlink(path.join(dirPath, file));
                ctx.increment(`${label}.deleted`);
                deletedCount += 1;
            }
            catch (err) {
                ctx.increment(`${label}.failed`);
                ctx.error(`Failed to delete file: ${file}`, {
                    error: err instanceof Error ? err.message : String(err),
                });
            }
        }

        ctx.info(`Finished cleanup for ${label}. Deleted ${deletedCount} files.`);
    });
};
