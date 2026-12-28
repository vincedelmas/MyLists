import {beforeEach, describe, expect, it, vi} from "vitest";
import type {ImportItemsSelect} from "@/shared/types/imports.types";
import {ImportItemStatus, ImportJobStatus, MediaType, Status} from "@/shared/utils/enums";


const mocks = vi.hoisted(() => ({
    applyItemOutcomes: vi.fn(),
    claimNextQueuedJob: vi.fn(),
    requeueInterruptedJobs: vi.fn(),
    markProcessingJobFailed: vi.fn(),
    pauseProcessingJob: vi.fn(),
    markItemsProcessing: vi.fn(),
    finalizeProcessingJob: vi.fn(),
    getQueuedItemsByMediaType: vi.fn(),
}));


vi.mock("@/server/domain/imports/import.reads", () => ({
    getQueuedItemsByMediaType: mocks.getQueuedItemsByMediaType,
}));
vi.mock("@/server/domain/imports/import.mutations", () => ({
    applyItemOutcomes: mocks.applyItemOutcomes,
    claimNextQueuedJob: mocks.claimNextQueuedJob,
    requeueInterruptedJobs: mocks.requeueInterruptedJobs,
    markProcessingJobFailed: mocks.markProcessingJobFailed,
    pauseProcessingJob: mocks.pauseProcessingJob,
    markItemsProcessing: mocks.markItemsProcessing,
    finalizeProcessingJob: mocks.finalizeProcessingJob,
}));


const { processNextJob } = await import("@/server/domain/imports/import-job.processor");


describe("processNextJob", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.markProcessingJobFailed.mockReturnValue({ id: 10, status: ImportJobStatus.FAILED });
    });

    it("marks queued items processing, dispatches only claimed items, applies yielded outcomes, and finalizes", async () => {
        const movieItem = createItem(1, MediaType.MOVIES);
        const skippedMovieItem = createItem(2, MediaType.MOVIES);
        const finalJob = { id: 10, status: ImportJobStatus.COMPLETED };
        const matcher = {
            match: vi.fn().mockImplementation(async function* (_context, items: ImportItemsSelect[]) {
                yield [{ itemId: items[0].id, status: ImportItemStatus.COMPLETED, matchedMediaId: 101 }];
            }),
        };
        const matcherRegistry = createMatcherRegistryStub();

        mocks.claimNextQueuedJob.mockReturnValue({ id: 10, userId: 42 });
        mocks.getQueuedItemsByMediaType.mockReturnValue(new Map([[MediaType.MOVIES, [movieItem, skippedMovieItem]]]));
        mocks.markItemsProcessing.mockReturnValue([{ id: movieItem.id }]);
        mocks.finalizeProcessingJob.mockReturnValue(finalJob);
        matcherRegistry.get.mockReturnValue(matcher);

        await expect(processNextJob(matcherRegistry as any)).resolves.toBe(finalJob);

        expect(mocks.markItemsProcessing).toHaveBeenCalledWith(10, [1, 2]);
        expect(matcher.match).toHaveBeenCalledWith({ jobId: 10, userId: 42 }, [movieItem]);
        expect(mocks.applyItemOutcomes).toHaveBeenCalledWith(10, [
            { itemId: 1, status: ImportItemStatus.COMPLETED, matchedMediaId: 101 },
        ]);
        expect(mocks.finalizeProcessingJob).toHaveBeenCalledWith(10);
    });

    it("returns the failed job with a user-facing message when processing crashes", async () => {
        const movieItem = createItem(1, MediaType.MOVIES);
        const error = new Error("Matcher missing");
        const matcherRegistry = createMatcherRegistryStub();

        mocks.claimNextQueuedJob.mockReturnValue({ id: 10, userId: 42 });
        mocks.getQueuedItemsByMediaType.mockReturnValue(new Map([[MediaType.MOVIES, [movieItem]]]));
        mocks.markItemsProcessing.mockReturnValue([{ id: movieItem.id }]);
        matcherRegistry.get.mockImplementation(() => {
            throw error;
        });

        await expect(processNextJob(matcherRegistry as any)).resolves.toMatchObject({ id: 10, status: ImportJobStatus.FAILED });
        expect(mocks.markProcessingJobFailed).toHaveBeenCalledWith(10, expect.stringContaining("Please try importing the file again"));
    });

    it("propagates an error if a failed job cannot be persisted", async () => {
        const error = new Error("Database unavailable");
        mocks.claimNextQueuedJob.mockReturnValue({ id: 10, userId: 42 });
        mocks.getQueuedItemsByMediaType.mockImplementation(() => { throw error; });
        mocks.markProcessingJobFailed.mockImplementation(() => { throw error; });

        await expect(processNextJob(createMatcherRegistryStub() as any)).rejects.toBe(error);
    });
});


const createMatcherRegistryStub = () => ({
    get: vi.fn(),
});


const createItem = (id: number, mediaType: MediaType): ImportItemsSelect => ({
    id,
    jobId: 10,
    mediaType,
    rowNumber: id + 1,
    statusReason: null,
    name: `Item ${id}`,
    releaseDate: "2024",
    externalApiId: null,
    matchedMediaId: null,
    externalApiSource: null,
    status: ImportItemStatus.QUEUED,
    createdAt: "2024-01-01 00:00:00",
    updatedAt: "2024-01-01 00:00:00",
    payload: { status: Status.COMPLETED },
});
