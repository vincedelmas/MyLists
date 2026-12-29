import {eq} from "drizzle-orm";
import * as schema from "@/server/database/schema";
import {beforeEach, describe, expect, it, vi} from "bun:test";
import type {HltbApi} from "@/server/api-providers/api/hltb.api";
import type {IgdbApi} from "@/server/api-providers/api/igdb.api";
import type {IgdbGameDetails} from "@/server/api-providers/api/provider.types";
import {getActiveTestDb, setupTestDb} from "@/server/database/test-db";
import {createGamesReads} from "@/server/domain/media/games/games.reads";
import {createGamesMutations} from "@/server/domain/media/games/games.mutations";
import {createGamesIngestionService, createIgdbGamesProvider} from "./igdb-games.provider";
import {saveImageFromUrl} from "@/server/core/images/image-saver";


vi.mock("@/server/database/db", () => ({ getDb: () => getActiveTestDb() }));
vi.mock("@/server/core/images/image-saver", () => ({ saveImageFromUrl: vi.fn().mockResolvedValue("game.jpg") }));

const igdb = {
    search: vi.fn<IgdbApi["search"]>(),
    getAdvancedSearchOptions: vi.fn<IgdbApi["getAdvancedSearchOptions"]>(),
    getGameDetails: vi.fn<IgdbApi["getGameDetails"]>(),
    getGamesDetails: vi.fn<IgdbApi["getGamesDetails"]>(),
    findGameIdsBySteamAppIds: vi.fn<IgdbApi["findGameIdsBySteamAppIds"]>(),
    getTrendingGames: vi.fn<IgdbApi["getTrendingGames"]>(),
};
const hltb = { search: vi.fn<HltbApi["search"]>() };
const gamesReads = createGamesReads();
const ingestion = createGamesIngestionService(hltb, gamesReads, createGamesMutations(gamesReads), createIgdbGamesProvider(igdb));
const gameDetails: IgdbGameDetails = {
    id: 123,
    name: "Updated game",
    url: "https://www.igdb.com/games/test-game",
    summary: "Updated synopsis",
    cover: { image_id: "cover" },
};


describe("IGDB game ingestion", () => {
    const testDb = setupTestDb();

    beforeEach(() => {
        vi.clearAllMocks();
        igdb.getGameDetails.mockResolvedValue(gameDetails);
        igdb.getGamesDetails.mockResolvedValue([gameDetails]);
        hltb.search.mockResolvedValue({ name: gameDetails.name, mainStory: "12.5", mainExtra: "24", completionist: "36" });

        testDb.db.insert(schema.games).values({
            apiId: 123,
            name: "Original game",
            imageCover: "original.jpg",
            lastApiUpdate: "2000-01-01 00:00:00",
            hltbMainTime: 10,
            hltbMainAndExtraTime: 20,
            hltbTotalCompleteTime: 30,
        }).run();
    });

    it.each(["import", "individual refresh", "bulk refresh"])("saves landscape artwork and exposes its CDN URL during %s", async (mode) => {
        const details: IgdbGameDetails = {
            ...gameDetails,
            id: mode === "import" ? 456 : gameDetails.id,
            artworks: [
                { image_id: "portrait", width: 600, height: 900 },
                { image_id: "square", width: 900, height: 900 },
                { image_id: "landscape", width: 1920, height: 1080 },
            ],
        };
        igdb.getGameDetails.mockResolvedValue(details);
        igdb.getGamesDetails.mockResolvedValue([details]);

        if (mode === "import") {
            await ingestion.storeFromExternal(details.id);
        }
        else if (mode === "individual refresh") {
            await ingestion.refreshFromExternal(details.id);
        }
        else {
            for await (const result of ingestion.bulkRefresh()) {
                expect(result.state).toBe("fulfilled");
            }
        }

        const game = testDb.db.select().from(schema.games).where(eq(schema.games.apiId, details.id)).get()!;
        expect(game.backdropImageId).toBe("landscape");
        const media = gamesReads.findAllAssociatedDetails(game.id);
        expect(media?.providerData?.backdropUrl).toBe("https://images.igdb.com/igdb/image/upload/t_1080p/landscape.jpg");
        expect(saveImageFromUrl).toHaveBeenCalledTimes(1);
    });

    it.each<{ label: string; artworks?: { image_id: string; width: number; height: number }[] }>([
        { label: "missing", artworks: undefined },
        { label: "portrait-only", artworks: [{ image_id: "portrait", width: 600, height: 900 }] },
    ])("keeps the backdrop unavailable without landscape artwork ($label)", async ({ artworks }) => {
        igdb.getGameDetails.mockResolvedValueOnce({ ...gameDetails, artworks });

        await ingestion.refreshFromExternal(gameDetails.id);

        const game = testDb.db.select().from(schema.games).where(eq(schema.games.apiId, gameDetails.id)).get()!;
        expect(game.backdropImageId).toBeNull();
        const media = gamesReads.findAllAssociatedDetails(game.id);
        expect(media?.providerData?.backdropUrl).toBeNull();
    });

    it.each(["refresh", "edit"])("preserves HLTB changes saved by a %s while a background lookup is pending", async (mode) => {
        testDb.db.update(schema.games).set({ hltbMainTime: null, hltbMainAndExtraTime: null, hltbTotalCompleteTime: null })
            .where(eq(schema.games.apiId, 123)).run();
        const game = testDb.db.select().from(schema.games).where(eq(schema.games.apiId, 123)).get()!;
        let finishLookup!: (data: Awaited<ReturnType<HltbApi["search"]>>) => void;
        hltb.search.mockImplementationOnce(() => new Promise(resolve => { finishLookup = resolve; }));
        const lookup = ingestion.checkMissingHltb(game.id);

        if (mode === "refresh") {
            await ingestion.refreshFromExternal(123);
        }
        else {
            testDb.db.update(schema.games).set({ hltbMainTime: 42 }).where(eq(schema.games.id, game.id)).run();
        }
        const before = testDb.db.select().from(schema.games).where(eq(schema.games.id, game.id)).get()!;
        finishLookup({ name: game.name, mainStory: null, mainExtra: null, completionist: null });

        await expect(lookup).resolves.toMatchObject({
            hltbMainTime: before.hltbMainTime,
            hltbLastCheckedAt: before.hltbLastCheckedAt,
        });
        expect(testDb.db.select().from(schema.games).where(eq(schema.games.id, game.id)).get()).toEqual(before);
    });

    it("preserves completion times while bulk refreshing IGDB metadata", async () => {
        const results = [];
        for await (const result of ingestion.bulkRefresh()) results.push(result);

        expect(results).toEqual([{ apiId: 123, state: "fulfilled", reason: undefined }]);
        expect(igdb.getGamesDetails).toHaveBeenCalledWith([123]);
        expect(hltb.search).not.toHaveBeenCalled();
        const updated = testDb.db.select().from(schema.games).where(eq(schema.games.apiId, 123)).get();
        expect(updated).toMatchObject({
            name: "Updated game",
            synopsis: "Updated synopsis",
            hltbMainTime: 10,
            hltbMainAndExtraTime: 20,
            hltbTotalCompleteTime: 30,
        });
        expect(updated?.lastApiUpdate).not.toBe("2000-01-01 00:00:00");
    });

    it.each(["individual", "bulk"])("preserves the existing cover when a download fails during %s refresh", async (mode) => {
        vi.mocked(saveImageFromUrl).mockResolvedValueOnce("default.jpg");

        if (mode === "bulk") {
            const results = [];
            for await (const result of ingestion.bulkRefresh()) results.push(result);
            expect(results).toEqual([{ apiId: 123, state: "fulfilled", reason: undefined }]);
        }
        else {
            await expect(ingestion.refreshFromExternal(123)).resolves.toBe(true);
        }

        expect(testDb.db.select().from(schema.games).where(eq(schema.games.apiId, 123)).get()).toMatchObject({
            name: "Updated game",
            synopsis: "Updated synopsis",
            imageCover: expect.stringMatching(/\/original\.jpg$/),
        });
    });

});
