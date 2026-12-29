import {describe, expect, it, vi} from "bun:test";
import {ImportJobStatus} from "@/shared/utils/enums";
import {drainImportJobs} from "@/server/domain/imports/import-drain";


describe("drainImportJobs", () => {
    it("processes jobs sequentially until no queued job is claimed", async () => {
        const runNextJob = vi.fn()
            .mockResolvedValueOnce({ id: 1, userId: 10, status: ImportJobStatus.COMPLETED })
            .mockResolvedValueOnce({ id: 2, userId: 10, status: ImportJobStatus.COMPLETED_WITH_ERRORS })
            .mockResolvedValueOnce(null);

        await expect(drainImportJobs(runNextJob)).resolves.toEqual({ failedJobs: 0, processedJobs: 2, userIds: [10] });
        expect(runNextJob).toHaveBeenCalledTimes(3);
    });

    it("stops on infrastructure errors instead of retrying forever", async () => {
        const error = new Error("Database unavailable");
        const runNextJob = vi.fn().mockRejectedValue(error);
        await expect(drainImportJobs(runNextJob)).rejects.toBe(error);
        expect(runNextJob).toHaveBeenCalledOnce();
    });

    it("counts paused attempts so completed rows still trigger statistics recomputation", async () => {
        const runNextJob = vi.fn()
            .mockResolvedValueOnce({ id: 1, userId: 10, status: ImportJobStatus.QUEUED })
            .mockResolvedValueOnce({ id: 2, userId: 10, status: ImportJobStatus.COMPLETED })
            .mockResolvedValueOnce(null);

        await expect(drainImportJobs(runNextJob)).resolves.toEqual({ failedJobs: 0, processedJobs: 2, userIds: [10] });
    });
});
