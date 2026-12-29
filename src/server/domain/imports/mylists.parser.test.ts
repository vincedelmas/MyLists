import {describe, expect, it} from "bun:test";
import {MAX_IMPORT_ROWS} from "@/shared/utils/constants";
import {parseMyListsJson} from "@/server/domain/imports/mylists.parser";
import {ApiProviderType, ImportItemStatus, MediaType, Status} from "@/shared/utils/enums";
import {MYLISTS_IMPORT_VERSION} from "@/shared/utils/constants";
import {MYLISTS_FORMAT_ERROR} from "@/server/domain/imports/mylists-format";


const toJson = (items: unknown[], overrides: Record<string, unknown> = {}) => JSON.stringify({
    formatVersion: MYLISTS_IMPORT_VERSION,
    items,
    ...overrides,
});


describe("parseMyListsJson", () => {
    it("parses mixed media types including auto-routed tv in one file and preserves source metadata", () => {
        const parsed = parseMyListsJson(toJson([
            {
                mediaType: MediaType.MOVIES,
                imdbId: "tt1160419",
                mediaName: "Dune",
                releaseDate: "2021",
                status: Status.COMPLETED,
                rating: 9,
                favorite: true,
            },
            {
                mediaType: "tv",
                imdbId: "tt2560140",
                mediaName: "Attack on Titan",
                releaseDate: "2013",
                status: Status.IN_PROGRESS,
                rating: 9.5,
            },
            {
                mediaType: MediaType.BOOKS,
                isbn: "978-0-441-17271-9",
                mediaName: "Dune",
                status: Status.PLANNED,
            },
            {
                mediaType: MediaType.GAMES,
                steamAppId: 1145360,
                mediaName: "Hades",
                status: Status.IN_PROGRESS,
                playtime: 4200,
                platform: "PC",
            },
        ], { source: "IMDb" }));

        expect(parsed).toMatchObject({
            source: "imdb",
            totalCount: 4,
            failedCount: 0,
            items: [
                {
                    rowNumber: 1,
                    name: "Dune",
                    releaseDate: "2021",
                    externalApiId: null,
                    externalApiSource: null,
                    mediaType: MediaType.MOVIES,
                    status: ImportItemStatus.QUEUED,
                    payload: { imdbId: "tt1160419", status: Status.COMPLETED, rating: 9, favorite: true },
                },
                {
                    rowNumber: 2,
                    mediaType: "tv",
                    name: "Attack on Titan",
                    status: ImportItemStatus.QUEUED,
                    payload: { imdbId: "tt2560140", status: Status.IN_PROGRESS, rating: 9.5 },
                },
                {
                    rowNumber: 3,
                    name: "Dune",
                    mediaType: MediaType.BOOKS,
                    status: ImportItemStatus.QUEUED,
                    payload: { isbn: "9780441172719", status: Status.PLANNED },
                },
                {
                    rowNumber: 4,
                    name: "Hades",
                    mediaType: MediaType.GAMES,
                    status: ImportItemStatus.QUEUED,
                    payload: { steamAppId: "1145360", status: Status.IN_PROGRESS, playtime: 4200, platform: "PC" },
                },
            ],
        });
    });

    it("rejects invalid JSON, wrong formatVersion, empty items, and files exceeding MAX_IMPORT_ROWS", () => {
        expect(() => parseMyListsJson("{not-json")).toThrow(MYLISTS_FORMAT_ERROR);
        expect(() => parseMyListsJson(toJson([{ mediaType: MediaType.MOVIES, mediaName: "Dune", status: Status.COMPLETED }], { formatVersion: 2 })))
            .toThrow(MYLISTS_FORMAT_ERROR);
        expect(() => parseMyListsJson(toJson([]))).toThrow("no items");

        const item = { mediaType: MediaType.MOVIES, mediaName: "Fight Club", status: Status.COMPLETED };
        const maxItems = Array.from({ length: MAX_IMPORT_ROWS }, () => item);
        expect(parseMyListsJson(toJson(maxItems)).totalCount).toBe(MAX_IMPORT_ROWS);
        expect(() => parseMyListsJson(toJson([...maxItems, item]))).toThrow(`Max is ${MAX_IMPORT_ROWS}`);
    });

    it("fails invalid items individually while queuing valid ones", () => {
        const parsed = parseMyListsJson(toJson([
            {
                mediaType: MediaType.GAMES,
                mediaName: "Valid Game",
                externalApiId: "114795",
                externalApiSource: ApiProviderType.IGDB,
                status: Status.COMPLETED,
                achievementsUnlocked: 10,
                achievementsTotal: 20,
            },
            {
                mediaType: MediaType.GAMES,
                mediaName: "Invalid Achievements",
                externalApiId: "114796",
                externalApiSource: ApiProviderType.IGDB,
                status: Status.COMPLETED,
                achievementsUnlocked: 12,
                achievementsTotal: 10,
            },
            {
                mediaType: MediaType.MOVIES,
                externalApiId: "550",
                status: Status.COMPLETED,
            },
            {
                mediaType: MediaType.MOVIES,
                status: Status.COMPLETED,
            },
            {
                mediaType: "podcasts",
                mediaName: "Unknown",
                status: Status.COMPLETED,
            },
        ]));

        expect(parsed.totalCount).toBe(5);
        expect(parsed.failedCount).toBe(4);
        expect(parsed.items[0].status).toBe(ImportItemStatus.QUEUED);
        expect(parsed.items[1]).toMatchObject({
            rowNumber: 2,
            status: ImportItemStatus.FAILED,
            statusReason: expect.stringContaining("Unlocked achievements cannot exceed total achievements."),
        });
        expect(parsed.items[2]).toMatchObject({
            rowNumber: 3,
            status: ImportItemStatus.FAILED,
            statusReason: expect.stringContaining('externalApiSource must be "tmdb"'),
        });
        expect(parsed.items[3]).toMatchObject({
            rowNumber: 4,
            status: ImportItemStatus.FAILED,
            statusReason: expect.stringContaining("Provide externalApiId"),
        });
        expect(parsed.items[4]).toMatchObject({
            rowNumber: 5,
            mediaType: null,
            status: ImportItemStatus.FAILED,
            statusReason: expect.stringContaining("Unsupported media type"),
        });
    });
});
