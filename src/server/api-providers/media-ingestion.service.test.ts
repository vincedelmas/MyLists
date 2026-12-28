import {beforeEach, describe, expect, it, vi} from "vitest";
import {createMediaIngestionService} from "@/server/api-providers/media-ingestion.service";

const transactionMocks = vi.hoisted(() => ({
    withTransaction: vi.fn(),
}));


vi.mock("@/server/database/async-storage", () => transactionMocks);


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

        const reads = {
            getMediaIdsToBeRefreshed: vi.fn().mockReturnValue([110492, 247718]),
        };
        const mutations = {
            updateMediaWithDetails: vi.fn().mockReturnValue(true),
        };

        const service = createMediaIngestionService({
            provider,
            reads: reads as any,
            mutations: mutations as any,
            refreshCandidates: {
                getCandidateApiIds: reads.getMediaIdsToBeRefreshed,
            },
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
        const reads = {
            findByApiId: vi.fn().mockReturnValue(undefined),
        };
        const mutations = {
            storeMediaWithDetails: vi.fn().mockImplementation(() => {
                expect(transactionActive).toBe(true);
                return 42;
            }),
        };
        const service = createMediaIngestionService({
            provider,
            reads: reads as any,
            mutations: mutations as any,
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
        const reads = {
            findByApiIds: vi.fn().mockReturnValue([{ id: 10, apiId: 1 }]),
        };
        const mutations = {
            storeMediaWithDetails: vi.fn().mockReturnValue(20),
        };
        const enricher = vi.fn().mockImplementation(async (details) => ({ ...details, enriched: true }));
        const service = createMediaIngestionService({
            provider,
            reads: reads as any,
            mutations: mutations as any,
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
        const mutations = {
            updateMediaWithDetails: vi.fn().mockImplementation(({ apiId }) => {
                if (apiId === 3) throw updateError;
                return true;
            }),
        };
        const service = createMediaIngestionService({
            provider,
            reads: {} as any,
            mutations: mutations as any,
            refreshCandidates: {
                getCandidateApiIds: vi.fn().mockResolvedValue([1, 2, 3]),
            },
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
