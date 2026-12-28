import {beforeEach, describe, expect, it, vi} from "vitest";
import type {TaskResult} from "@/shared/types/tasks.types";
import type {TaskContext} from "@/server/tasks/task-context";
import {runTask} from "@/server/tasks/task-runner";


const { handler, saveTaskToDb } = vi.hoisted(() => ({
    handler: vi.fn<(ctx: TaskContext, input: Record<string, never>) => Promise<void>>(),
    saveTaskToDb: vi.fn<(data: TaskResult) => void>(),
}));

vi.mock("@/server/tasks/registry", () => ({ getTask: () => ({ handler }) }));
vi.mock("@/server/tasks/task-history.mutations", () => ({
    saveTaskToDb,
}));
vi.mock("@/server/core/logger", () => ({
    logger: { child: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) },
}));


const options = { taskName: "maintenance", input: {}, triggeredBy: "cron/cli" } as const;


describe("runTask", () => {
    beforeEach(() => {
        vi.resetAllMocks();
    });

    it("saves the failed task before rejecting a swallowed step error", async () => {
        handler.mockImplementation(async (ctx) => {
            await ctx.step("refresh", async () => {
                throw new Error("Provider unavailable");
            });
        });

        await expect(runTask(options)).rejects.toThrow("Provider unavailable");
        expect(saveTaskToDb).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
            status: "failed",
            errorMessage: "Provider unavailable",
            steps: [expect.objectContaining({ name: "refresh", status: "failed" })],
        }));
    });

    it("preserves an unhandled error after saving the failure", async () => {
        const error = new Error("Task initialization failed", { cause: new Error("Connection lost") });
        handler.mockRejectedValue(error);

        await expect(runTask(options)).rejects.toBe(error);
        expect(saveTaskToDb).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
            status: "failed",
            errorMessage: error.message,
        }));
    });

});
