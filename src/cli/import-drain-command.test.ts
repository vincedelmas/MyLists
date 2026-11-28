import {tmpdir} from "node:os";
import {join} from "node:path";
import {mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";


const { drainImportJobs } = vi.hoisted(() => ({
    drainImportJobs: vi.fn(),
}));

const { runTask } = vi.hoisted(() => ({
    runTask: vi.fn(),
}));

const { getContainer } = vi.hoisted(() => ({
    getContainer: vi.fn(),
}));

const { logger } = vi.hoisted(() => ({
    logger: {
        info: vi.fn(),
    },
}));


vi.mock("@/lib/server/core/logger", () => ({ logger }));
vi.mock("@/lib/server/tasks/task-runner", () => ({ runTask }));
vi.mock("@/lib/server/core/container", () => ({ getContainer }));
vi.mock("@/lib/server/domain/imports/import-drain", () => ({ drainImportJobs }));


const { runImportDrainCommand } = await import("@/cli/import-drain-command");


describe("runImportDrainCommand", () => {
    let directory: string;
    let databasePath: string;
    const importProcessor = { requeueInterruptedJobs: vi.fn() };
    const achievements = { evaluateUserAll: vi.fn() };

    beforeEach(() => {
        vi.resetAllMocks();
        directory = mkdtempSync(join(tmpdir(), "mylists-drain-command-"));
        databasePath = join(directory, "site.db");
        writeFileSync(databasePath, "");
        getContainer.mockResolvedValue({ services: { importProcessor, achievements } });
    });

    afterEach(() => rmSync(directory, { recursive: true, force: true }));

    it("releases the lock after recovery fails, allows a later run, and evaluates achievements after stats", async () => {
        importProcessor.requeueInterruptedJobs.mockImplementationOnce(() => { throw new Error("Database unavailable"); });
        await expect(runImportDrainCommand(databasePath)).rejects.toThrow("Database unavailable");
        expect(drainImportJobs).not.toHaveBeenCalled();

        const callOrder: string[] = [];
        runTask.mockImplementation(async () => {
            callOrder.push("compute-users-stats");
        });
        achievements.evaluateUserAll.mockImplementation(() => {
            callOrder.push("evaluate-achievements");
            return [];
        });

        drainImportJobs.mockResolvedValue({ failedJobs: 0, processedJobs: 1, userIds: [10] });
        await expect(runImportDrainCommand(databasePath)).resolves.toEqual({ failedJobs: 0, processedJobs: 1, userIds: [10] });
        expect(achievements.evaluateUserAll).toHaveBeenCalledWith(10);
        expect(callOrder).toEqual(["compute-users-stats", "evaluate-achievements"]);
    });
});
