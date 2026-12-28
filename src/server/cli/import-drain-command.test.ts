import {tmpdir} from "node:os";
import {join} from "node:path";
import {mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";


const mocks = vi.hoisted(() => ({
    runTask: vi.fn(),
    drainImportJobs: vi.fn(),
    requeueInterruptedJobs: vi.fn(),
    evaluateUserAll: vi.fn(),
    logger: { info: vi.fn() },
}));


vi.mock("@/server/core/logger", () => ({ logger: mocks.logger }));
vi.mock("@/server/tasks/task-runner", () => ({ runTask: mocks.runTask }));
vi.mock("@/server/domain/imports/import-drain", () => ({ drainImportJobs: mocks.drainImportJobs }));
vi.mock("@/server/domain/imports/import-job.processor", () => ({ requeueInterruptedJobs: mocks.requeueInterruptedJobs }));
vi.mock("@/server/domain/achievements/achievements.service", () => ({ evaluateUserAll: mocks.evaluateUserAll }));


const { runImportDrainCommand } = await import("@/server/cli/import-drain-command");


describe("runImportDrainCommand", () => {
    let directory: string;
    let databasePath: string;

    beforeEach(() => {
        vi.resetAllMocks();
        directory = mkdtempSync(join(tmpdir(), "mylists-drain-command-"));
        databasePath = join(directory, "site.db");
        writeFileSync(databasePath, "");
    });

    afterEach(() => rmSync(directory, { recursive: true, force: true }));

    it("releases the lock after recovery fails, allows a later run, and evaluates achievements after stats", async () => {
        mocks.requeueInterruptedJobs.mockImplementationOnce(() => { throw new Error("Database unavailable"); });
        await expect(runImportDrainCommand(databasePath)).rejects.toThrow("Database unavailable");
        expect(mocks.drainImportJobs).not.toHaveBeenCalled();

        const callOrder: string[] = [];
        mocks.runTask.mockImplementation(async () => {
            callOrder.push("compute-users-stats");
        });
        mocks.evaluateUserAll.mockImplementation(() => {
            callOrder.push("evaluate-achievements");
            return [];
        });

        mocks.drainImportJobs.mockResolvedValue({ failedJobs: 0, processedJobs: 1, userIds: [10] });
        await expect(runImportDrainCommand(databasePath)).resolves.toEqual({ failedJobs: 0, processedJobs: 1, userIds: [10] });
        expect(mocks.evaluateUserAll).toHaveBeenCalledWith(10);
        expect(callOrder).toEqual(["compute-users-stats", "evaluate-achievements"]);
    });
});
