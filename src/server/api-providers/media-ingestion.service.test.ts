import {beforeEach, describe, expect, it, vi} from "bun:test";
import {createMediaIngestionService} from "@/server/api-providers/media-ingestion.service";

const transactionMocks = vi.hoisted(() => ({
    withTransaction: vi.fn(),
}));


vi.mock("@/server/database/async-storage", () => transactionMocks);


const createReadsStub = () => ({
    findByApiId: vi.fn(),
    findByApiIds: vi.fn(),
});

const createMutationsStub = () => ({
    lockByApiId: vi.fn(),
    storeMediaWithDetails: vi.fn(),
    updateMediaWithDetails: vi.fn(),
});


describe("createMediaIngestionService", () => {
    beforeEach(() => {
        transactionMocks.withTransaction.mockReset();
        transactionMocks.withTransaction.mockImplementation((action) => action({}));
    });

    it("runs each bulk media update in its own transaction", async () => {
        const provider = {
            search: vi.fn(),
            getDetails: vi.fn().mockImplementation(async (apiId) => ({ apiId })),
        } as const;

        const getRefreshCandidates = vi.fn().mockReturnValue([110492, 247718]);
        const mutations = createMutationsStub();
        mutations.updateMediaWithDetails.mockReturnValue(true);

        const service = createMediaIngestionService({
            provider,
            reads: createReadsStub(),
            mutations,
            getRefreshCandidates,
        });

        const results = [];
        for await (const result of service.bulkRefresh()) {
            results.push(result);
        }

        expect(results).toEqual([
            { apiId: 110492, state: "fulfilled", reason: undefined },
            { apiId: 247718, state: "fulfilled", reason: undefined },
        ]);
        expect(transactionMocks.withTransaction).toHaveBeenCalledTimes(2);
        expect(mutations.updateMediaWithDetails).toHaveBeenCalledTimes(2);
    });

    it("opens a transaction only after external store details are prepared", async () => {
        let transactionActive = false;
        transactionMocks.withTransaction.mockImplementation((action) => {
            transactionActive = true;
            try {
                return action({});
            }
            finally {
                transactionActive = false;
            }
        });

        const provider = {
            search: vi.fn(),
            getDetails: vi.fn().mockImplementation(async (apiId) => {
                expect(transactionActive).toBe(false);
                return { apiId };
            }),
        } as const;

        const enricher = vi.fn().mockImplementation(async (details) => {
            expect(transactionActive).toBe(false);
            return details;
        });
        const reads = createReadsStub();
        reads.findByApiId.mockReturnValue(undefined);
        const mutations = createMutationsStub();
        mutations.storeMediaWithDetails.mockImplementation(() => {
            expect(transactionActive).toBe(true);
            return 42;
        });
        const service = createMediaIngestionService({
            provider,
            reads,
            mutations,
            enrichers: [enricher],
        });

        await expect(service.storeFromExternal(123)).resolves.toBe(42);
        expect(transactionMocks.withTransaction).toHaveBeenCalledOnce();
        expect(mutations.storeMediaWithDetails).toHaveBeenCalledOnce();
    });

    it("stores only unique missing ids through the provider batch capability", async () => {
        const provider = {
            search: vi.fn(),
            getDetails: vi.fn(),
            getDetailsBatch: vi.fn().mockResolvedValue(new Map([
                ["2", { apiId: 2 }],
            ])),
        };
        const reads = createReadsStub();
        reads.findByApiIds.mockReturnValue([{ id: 10, apiId: 1 }]);
        const mutations = createMutationsStub();
        mutations.storeMediaWithDetails.mockReturnValue(20);
        const enricher = vi.fn().mockImplementation(async (details) => ({ ...details, enriched: true }));
        const service = createMediaIngestionService({
            provider,
            reads,
            mutations,
            enrichers: [enricher],
        });

        const result = await service.storeBatchFromExternal([1, "1", 2, 3]);

        expect(reads.findByApiIds).toHaveBeenCalledWith(["1", 2, 3]);
        expect(provider.getDetailsBatch).toHaveBeenCalledWith([2, 3]);
        expect(provider.getDetails).not.toHaveBeenCalled();
        expect(enricher).toHaveBeenCalledWith({ apiId: 2 }, { mode: "store", isBulk: true });
        expect(mutations.storeMediaWithDetails).toHaveBeenCalledWith({ apiId: 2, enriched: true });
        expect(transactionMocks.withTransaction).toHaveBeenCalledOnce();
        expect(result).toEqual(new Map([
            ["1", 10],
            ["2", 20],
        ]));
    });

    it("reports missing batch refresh details and per-item update failures independently", async () => {
        const updateError = new Error("Database update failed");
        const provider = {
            search: vi.fn(),
            getDetails: vi.fn(),
            getDetailsBatch: vi.fn().mockResolvedValue(new Map([
                ["1", { apiId: 1 }],
                ["3", { apiId: 3 }],
            ])),
        };
        const mutations = createMutationsStub();
        mutations.updateMediaWithDetails.mockImplementation(({ apiId }) => {
            if (apiId === 3) throw updateError;
            return true;
        });
        const service = createMediaIngestionService({
            provider,
            reads: createReadsStub(),
            mutations,
            getRefreshCandidates: vi.fn().mockResolvedValue([1, 2, 3]),
        });

        const results = [];
        for await (const result of service.bulkRefresh()) {
            results.push(result);
        }

        expect(results[0]).toEqual({ apiId: 1, state: "fulfilled", reason: undefined });
        expect(results[1]).toMatchObject({ apiId: 2, state: "rejected" });
        expect(results[1].reason).toMatchObject({ message: "Missing bulk details response" });
        expect(results[2]).toEqual({ apiId: 3, state: "rejected", reason: updateError });
        expect(mutations.updateMediaWithDetails).toHaveBeenCalledTimes(2);
        expect(transactionMocks.withTransaction).toHaveBeenCalledTimes(2);
    });

});
