
import {beforeEach, describe, expect, it, vi} from "vitest";
import {RpcNotFoundError} from "@/shared/schemas/rpc-errors.schema";
import {ParsedImport} from "@/shared/types/imports.types";
import {ImportItemStatus, ImportJobStatus, MediaType} from "@/shared/utils/enums";


const transactionMocks = vi.hoisted(() => ({
    withTransaction: vi.fn(),
}));


const { ImportService } = await import("@/server/domain/imports/import.service");


vi.mock("@/server/database/async-storage", () => transactionMocks);


describe("ImportService.createImportJob", () => {
    const parser = vi.fn();
    const repository = {
        createJob: vi.fn(),
        markJobFailed: vi.fn(),
        markJobQueued: vi.fn(),
        getJobItems: vi.fn(),
        countJobsAhead: vi.fn(),
        findJobForUser: vi.fn(),
        insertParsedItems: vi.fn(),
        deleteQueuedOrTerminalJob: vi.fn(),
        claimNextQueuedJob: vi.fn(),
        markItemsProcessing: vi.fn(),
        findActiveJobForUser: vi.fn(),
        incrementJobCounters: vi.fn(),
        settleProcessingItems: vi.fn(),
        finalizeProcessingJob: vi.fn(),
        markProcessingJobFailed: vi.fn(),
        requeueInterruptedJobs: vi.fn(),
        getQueuedItemsForProcessingJob: vi.fn(),
    };
    const service = new ImportService(repository as any, parser);

    beforeEach(() => {
        vi.resetAllMocks();
        transactionMocks.withTransaction.mockImplementation((action) => action());
        repository.createJob.mockReturnValue({
            id: 10,
            userId: 42,
            source: "mylists",
            status: ImportJobStatus.PARSING,
        });
        repository.findActiveJobForUser.mockReturnValue(null);
    });

    it("rejects when the parsing job changes state before it can be queued", () => {
        parser.mockReturnValue(createParsedImport());

        repository.markJobQueued.mockReturnValue(null);
        repository.markJobFailed.mockReturnValue(null);

        expect(() => service.createImportJob(42, "{}"))
            .toThrow("The import could not be saved. Please try again.");
    });

it("returns the number of jobs ahead of a queued job owned by the user", () => {
        const job = {
            id: 10,
            userId: 42,
            status: ImportJobStatus.QUEUED,
            createdAt: "2024-01-01 00:00:00",
        };
        repository.findJobForUser.mockReturnValue(job);
        repository.countJobsAhead.mockReturnValue(2);

        expect(service.getImportJob(42, 10)).toEqual({ job, jobsAhead: 2 });
        expect(repository.countJobsAhead).toHaveBeenCalledWith(job);
    });

it("does not expose another user's import job", () => {
        repository.findJobForUser.mockReturnValue(undefined);

        expect(() => service.getImportJob(999, 10)).toThrow();
        expect(repository.countJobsAhead).not.toHaveBeenCalled();
    });

it("returns paginated items only after verifying job ownership", () => {
        repository.findJobForUser.mockReturnValue({ id: 10, userId: 42 });
        repository.getJobItems.mockReturnValue({ items: [], total: 0 });

        expect(service.getJobItems(42, 10, { page: 2, perPage: 25, filter: "issues" }))
            .toEqual({ items: [], total: 0 });

        expect(repository.getJobItems).toHaveBeenCalledWith(10, { page: 2, perPage: 25, filter: "issues" });
    });

it("deletes an owned queued or terminal import job", () => {
        repository.deleteQueuedOrTerminalJob.mockReturnValue({ id: 10 });

        expect(service.deleteImportJob(42, 10)).toEqual({ id: 10 });
        expect(repository.deleteQueuedOrTerminalJob).toHaveBeenCalledWith(10, 42);
        expect(repository.findJobForUser).not.toHaveBeenCalled();
    });

it("does not expose another user's job after deletion is refused", () => {
        repository.deleteQueuedOrTerminalJob.mockReturnValue(null);
        repository.findJobForUser.mockReturnValue(undefined);

        expect(() => service.deleteImportJob(999, 10)).toThrow(RpcNotFoundError);
    });
});


const createParsedImport = (): ParsedImport => ({
    source: "mylists",
    totalCount: 1,
    failedCount: 0,
    items: [{
        rowNumber: 2,
        name: "Movie",
        statusReason: null,
        externalApiId: null,
        releaseDate: "2024",
        externalApiSource: null,
        mediaType: MediaType.MOVIES,
        status: ImportItemStatus.QUEUED,
        payload: { status: "Completed" },
    }],
});
