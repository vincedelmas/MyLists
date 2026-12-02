import {beforeEach, describe, expect, it, vi} from "vitest";
import type {ProviderSearchResult} from "@/lib/types/provider.types";
import {ImportItemOutcome, ImportItemsSelect} from "@/lib/types/imports.types";
import {ApiProviderType, ImportItemStatus, MediaType, Status} from "@/lib/utils/enums";
import {ProviderRequestError} from "@/lib/server/api-providers/api/provider-error";
import {
    filterImportCandidates,
    type MediaMatcher,
    resolveExternalBatches,
    writeMatchedItems,
} from "@/lib/server/domain/imports/media.matcher";
import {createTvMatcher} from "@/lib/server/domain/media/tv/tv.matcher";
import {createBooksMatcher} from "@/lib/server/domain/media/books/books.matcher";
import {createGamesMatcher} from "@/lib/server/domain/media/games/games.matcher";
import {createMangaMatcher} from "@/lib/server/domain/media/manga/manga.matcher";
import {createMoviesMatcher} from "@/lib/server/domain/media/movies/movies.matcher";


vi.mock("@/lib/server/core/logger", () => ({ logger: { warn: vi.fn() } }));


describe.each(Object.values(MediaType))("%s import matching", (mediaType) => {
    let matcher: MediaMatcher;
    let item: ImportItemsSelect;
    let service: any;
    let provider: any;
    let ingestion: any;

    beforeEach(() => {
        service = {
            findByApiIds: vi.fn().mockResolvedValue([]),
            findBySteamApiIds: vi.fn().mockResolvedValue([]),
            findByNames: vi.fn().mockResolvedValue([{ id: 100, name: "Requested Title", releaseDate: "2024-01-01" }]),
            findById: vi.fn().mockImplementation((id) => ({
                id, pages: 100, chapters: 100, name: "Requested Title",
                imageCover: "cover.jpg", publishers: null, releaseDate: null, language: null,
            })),
            getMediaEpsPerSeason: vi.fn().mockReturnValue([{ season: 1, episodes: 10 }]),
            bulkInsertUserMedia: vi.fn().mockImplementation(async (rows: { mediaId: number }[]) => rows.map(({ mediaId }) => ({ mediaId }))),
        };
        provider = {
            search: vi.fn().mockResolvedValue({ data: [], hasNextPage: false }),
            findTvByImdbId: vi.fn().mockResolvedValue([]),
            classifyTvByApiId: vi.fn(),
            findMovieIdsByImdbId: vi.fn().mockResolvedValue([]),
            findGameIdsBySteamAppIds: vi.fn().mockResolvedValue(new Map()),
        };
        ingestion = {
            storeFromExternal: vi.fn().mockResolvedValue(200),
            storeBatchFromExternal: vi.fn().mockResolvedValue(new Map([["200", 200]])),
        };
        const externalApiSource = mediaType === MediaType.GAMES ? ApiProviderType.IGDB
            : mediaType === MediaType.MANGA ? ApiProviderType.MANGA
                : mediaType === MediaType.BOOKS ? ApiProviderType.BOOKS
                    : ApiProviderType.TMDB;

        item = {
            id: 1,
            jobId: 10,
            rowNumber: 1,
            mediaType,
            externalApiSource,
            externalApiId: "200",
            name: "Requested Title",
            releaseDate: "2024",
            statusReason: null,
            matchedMediaId: null,
            status: ImportItemStatus.PROCESSING,
            createdAt: "2024-01-01 00:00:00",
            updatedAt: "2024-01-01 00:00:00",
            payload: {
                status: Status.COMPLETED,
                ...(mediaType === MediaType.SERIES || mediaType === MediaType.ANIME
                    ? { firstWatchProgress: 10, seasons: [{ season: 1, redo: 0, rating: null }] }
                    : {}),
            },
        };

        switch (mediaType) {
            case MediaType.BOOKS: matcher = createBooksMatcher(service, provider, ingestion); break;
            case MediaType.GAMES: matcher = createGamesMatcher(service, provider, ingestion); break;
            case MediaType.MANGA: matcher = createMangaMatcher(service, provider, ingestion); break;
            case MediaType.MOVIES: matcher = createMoviesMatcher(service, provider, ingestion); break;
            default: matcher = createTvMatcher(
                mediaType,
                { series: service, anime: service },
                provider,
                { series: ingestion, anime: ingestion },
            );
        }
    });

    const processItem = async () => {
        const outcomes: ImportItemOutcome[] = [];
        for await (const batch of matcher.match({ userId: 42, jobId: 10 }, [item])) outcomes.push(...batch);
        return outcomes;
    };

    it("fetches the supplied ID before accepting a different local title/date match", async () => {
        const expectedMediaType = mediaType === MediaType.SERIES || mediaType === MediaType.ANIME ? { mediaType } : {};
        expect(await processItem()).toEqual([{ itemId: 1, matchedMediaId: 200, ...expectedMediaType, status: ImportItemStatus.COMPLETED }]);
        expect(service.bulkInsertUserMedia).toHaveBeenCalledWith([expect.objectContaining({ userId: 42, mediaId: 200 })]);
        expect(provider.search).not.toHaveBeenCalled();
        expect(service.findByNames).not.toHaveBeenCalled();
        if (mediaType === MediaType.GAMES) expect(ingestion.storeBatchFromExternal).toHaveBeenCalledWith(["200"], false);
        else if (mediaType === MediaType.SERIES || mediaType === MediaType.ANIME) {
            expect(ingestion.storeFromExternal).toHaveBeenCalledWith("200", false, true);
        }
        else expect(ingestion.storeFromExternal).toHaveBeenCalledWith("200", false);
    });

    if (mediaType === MediaType.MOVIES) {
        it("resolves the IMDb ID before accepting a different local title/year match", async () => {
            item.externalApiId = null;
            item.externalApiSource = null;
            item.payload.imdbId = "tt1234567";
            provider.findMovieIdsByImdbId = vi.fn().mockResolvedValue([550]);

            expect(await processItem()).toEqual([{ itemId: 1, matchedMediaId: 200, status: ImportItemStatus.COMPLETED }]);
            expect(provider.findMovieIdsByImdbId).toHaveBeenCalledWith("tt1234567");
            expect(ingestion.storeFromExternal).toHaveBeenCalledWith(550, true);
            expect(service.bulkInsertUserMedia).toHaveBeenCalledWith([expect.objectContaining({ userId: 42, mediaId: 200 })]);
            expect(service.findByNames).not.toHaveBeenCalled();
            expect(provider.search).not.toHaveBeenCalled();
        });

        it.each([
            { resolution: "unresolved", candidateIds: [] },
            { resolution: "ambiguous", candidateIds: [550, 551] },
        ])("skips $resolution IMDb IDs without accepting a local title/year match", async ({ candidateIds }) => {
            item.externalApiId = null;
            item.externalApiSource = null;
            item.payload.imdbId = "tt1234567";
            provider.findMovieIdsByImdbId = vi.fn().mockResolvedValue(candidateIds);

            expect(await processItem()).toEqual([{
                itemId: 1,
                matchedMediaId: null,
                status: ImportItemStatus.SKIPPED,
                statusReason: expect.stringContaining("IMDb ID tt1234567"),
            }]);
            expect(provider.findMovieIdsByImdbId).toHaveBeenCalledWith("tt1234567");
            expect(service.findByNames).not.toHaveBeenCalled();
            expect(provider.search).not.toHaveBeenCalled();
            expect(ingestion.storeFromExternal).not.toHaveBeenCalled();
            expect(service.bulkInsertUserMedia).not.toHaveBeenCalled();
        });
    }

    if (mediaType === MediaType.SERIES || mediaType === MediaType.ANIME) {
        it("resolves IMDb ID and applies completion progress and fallback overall rating when seasons are omitted", async () => {
            item.externalApiId = null;
            item.externalApiSource = null;
            item.payload = { status: Status.COMPLETED, imdbId: "tt2560140", rating: 9 };
            service.getMediaEpsPerSeason.mockReturnValue([
                { season: 1, episodes: 10 },
                { season: 2, episodes: 12 },
            ]);
            provider.findTvByImdbId.mockResolvedValue([{ id: 1429, mediaType }]);

            expect(await processItem()).toEqual([{ itemId: 1, matchedMediaId: 200, mediaType, status: ImportItemStatus.COMPLETED }]);
            expect(provider.findTvByImdbId).toHaveBeenCalledWith("tt2560140");
            expect(ingestion.storeFromExternal).toHaveBeenCalledWith(1429, true, true);
            expect(service.bulkInsertUserMedia).toHaveBeenCalledWith([expect.objectContaining({
                rating: 9,
                total: 22,
                currentSeason: 2,
                currentEpisode: 12,
                seasons: [
                    { season: 1, redo: 0, rating: 9 },
                    { season: 2, redo: 0, rating: 9 },
                ],
            })]);
        });

        it("promotes In Progress shows to Completed when firstWatchProgress covers all available episodes", async () => {
            service.getMediaEpsPerSeason.mockReturnValue([
                { season: 1, episodes: 10 },
                { season: 2, episodes: 12 },
            ]);
            item.payload = { status: Status.IN_PROGRESS, firstWatchProgress: 22 };

            await processItem();

            expect(service.bulkInsertUserMedia).toHaveBeenCalledWith([expect.objectContaining({
                status: Status.COMPLETED,
                total: 22,
                currentSeason: 2,
                currentEpisode: 12,
            })]);
        });

        it("keeps In Progress when episodes remain and preserves Dropped even when all episodes are watched", async () => {
            service.getMediaEpsPerSeason.mockReturnValue([
                { season: 1, episodes: 10 },
                { season: 2, episodes: 12 },
            ]);
            item.payload = { status: Status.IN_PROGRESS, firstWatchProgress: 15 };
            await processItem();
            expect(service.bulkInsertUserMedia).toHaveBeenLastCalledWith([expect.objectContaining({
                status: Status.IN_PROGRESS,
                total: 15,
                currentSeason: 2,
                currentEpisode: 5,
            })]);

            item.payload = { status: Status.DROPPED, firstWatchProgress: 22 };
            await processItem();
            expect(service.bulkInsertUserMedia).toHaveBeenLastCalledWith([expect.objectContaining({
                status: Status.DROPPED,
                total: 22,
            })]);
        });

        it("starts active TV imports at S01.E01 when progress is omitted and clamps progress to available episodes", async () => {
            service.getMediaEpsPerSeason.mockReturnValue([{ season: 1, episodes: 1 }]);
            item.payload = { status: Status.IN_PROGRESS };

            await processItem();
            expect(service.bulkInsertUserMedia).toHaveBeenLastCalledWith([expect.objectContaining({
                status: Status.IN_PROGRESS,
                total: 1,
                currentSeason: 1,
                currentEpisode: 1,
            })]);

            service.getMediaEpsPerSeason.mockReturnValue([
                { season: 1, episodes: 10 },
                { season: 2, episodes: 12 },
            ]);
            item.payload = { status: Status.IN_PROGRESS, firstWatchProgress: 30 };

            await processItem();
            expect(service.bulkInsertUserMedia).toHaveBeenLastCalledWith([expect.objectContaining({
                status: Status.COMPLETED,
                total: 22,
                currentSeason: 2,
                currentEpisode: 12,
            })]);
        });
    }

    if (mediaType === MediaType.BOOKS) {
        it("resolves books by ISBN before name matching", async () => {
            item.externalApiId = null;
            item.externalApiSource = null;
            item.payload.isbn = "9780441172719";
            provider.search.mockResolvedValue({
                data: [{ id: "gb-dune", itemType: MediaType.BOOKS, name: "Dune", date: "1965" }],
                hasNextPage: false,
            });

            expect(await processItem()).toEqual([{ itemId: 1, matchedMediaId: 200, status: ImportItemStatus.COMPLETED }]);
            expect(provider.search).toHaveBeenCalledWith("", 1, { provider: ApiProviderType.BOOKS, isbn: "9780441172719" });
            expect(ingestion.storeFromExternal).toHaveBeenCalledWith("gb-dune", true);
            expect(service.findByNames).not.toHaveBeenCalled();
        });
    }

    if (mediaType === MediaType.GAMES) {
        it("resolves games by Steam App ID locally and via IGDB external_games batch lookup", async () => {
            item.externalApiId = null;
            item.externalApiSource = null;
            item.payload.steamAppId = "1145360";
            provider.findGameIdsBySteamAppIds.mockResolvedValue(new Map([["1145360", [200]]]));

            expect(await processItem()).toEqual([{ itemId: 1, matchedMediaId: 200, status: ImportItemStatus.COMPLETED }]);
            expect(service.findBySteamApiIds).toHaveBeenCalledWith(["1145360"]);
            expect(provider.findGameIdsBySteamAppIds).toHaveBeenCalledWith(["1145360"]);
            expect(ingestion.storeBatchFromExternal).toHaveBeenCalledWith(["200"], true);
            expect(service.findByNames).not.toHaveBeenCalled();
        });

        it("falls back to IGDB name+year search when no IGDB or Steam ID is supplied", async () => {
            item.externalApiId = null;
            item.externalApiSource = null;
            service.findByNames.mockResolvedValue([]);
            provider.search.mockResolvedValue({
                data: [{ id: 114795, itemType: MediaType.GAMES, name: "Requested Title", date: Math.floor(Date.UTC(2024, 5, 1) / 1000) }],
                hasNextPage: false,
            });

            expect(await processItem()).toEqual([{ itemId: 1, matchedMediaId: 200, status: ImportItemStatus.COMPLETED }]);
            expect(provider.search).toHaveBeenCalledWith("Requested Title", 1, {
                provider: ApiProviderType.IGDB,
                releaseYearFrom: 2024,
                releaseYearTo: 2024,
            });
            expect(ingestion.storeFromExternal).toHaveBeenCalledWith(114795, true);
        });
    }

    it("materializes completed progress using this media's own rules", async () => {
        item.payload.redo = 2;
        item.payload.playtime = 90;
        if (mediaType === MediaType.SERIES || mediaType === MediaType.ANIME) {
            item.payload.seasons = [{ season: 1, redo: 2, rating: 8 }];
        }

        await processItem();

        let expected: object;
        switch (mediaType) {
            case MediaType.BOOKS: expected = { redo: 2, actualPage: 100, total: 300 }; break;
            case MediaType.MANGA: expected = { redo: 2, currentChapter: 100, total: 300 }; break;
            case MediaType.MOVIES: expected = { redo: 2, total: 3 }; break;
            case MediaType.GAMES: expected = { playtime: 90 }; break;
            default: expected = { redo: 2, total: 30, currentSeason: 1, currentEpisode: 10, rating: 8 };
        }
        expect(service.bulkInsertUserMedia).toHaveBeenCalledWith([expect.objectContaining(expected)]);
    });

    if (mediaType !== MediaType.GAMES) {
        it("zeros redo when importing a Planned entry", async () => {
            item.payload = {
                status: Status.PLANNED,
                ...(mediaType === MediaType.SERIES || mediaType === MediaType.ANIME
                    ? { firstWatchProgress: 5, seasons: [{ season: 1, redo: 2, rating: null }] }
                    : { redo: 2 }),
            };

            await processItem();

            expect(service.bulkInsertUserMedia).toHaveBeenCalledWith([expect.objectContaining({
                status: Status.PLANNED,
                redo: 0,
                total: 0,
                ...(mediaType === MediaType.SERIES || mediaType === MediaType.ANIME
                    ? { currentSeason: 1, currentEpisode: 0, seasons: [{ season: 1, redo: 0, rating: null }] }
                    : {}),
            })]);
        });
    }

    it("rejects invalid payloads before inserting any entries", async () => {
        item.payload.status = "Invalid status";
        await expect(processItem()).rejects.toThrow();
        expect(service.bulkInsertUserMedia).not.toHaveBeenCalled();
    });

    if (mediaType === MediaType.BOOKS || mediaType === MediaType.MANGA) {
        it("preserves explicit progress and totals instead of replacing them with completion defaults", async () => {
            item.payload.total = 240;
            item.payload.actualPage = null;
            item.payload.currentChapter = 40;

            await processItem();

            expect(service.bulkInsertUserMedia).toHaveBeenCalledWith([expect.objectContaining({
                total: 240,
                ...(mediaType === MediaType.BOOKS ? { actualPage: null } : { currentChapter: 40 }),
            })]);
        });
    }

    if (mediaType === MediaType.MANGA) {
        it("uses supplied chapter progress for completed manga with an unknown length", async () => {
            service.findById.mockReturnValue({ chapters: null });
            item.payload.currentChapter = 40;
            item.payload.redo = 2;

            await processItem();

            expect(service.bulkInsertUserMedia).toHaveBeenCalledWith([expect.objectContaining({ currentChapter: 40, total: 120 })]);
        });
    }
});


describe("auto TV import matching", () => {
    it("routes tv items into series or anime via IMDb lookup and TMDB classification", async () => {
        const seriesService = {
            findByApiIds: vi.fn().mockResolvedValue([]),
            findByNames: vi.fn().mockResolvedValue([]),
            getMediaEpsPerSeason: vi.fn().mockReturnValue([{ season: 1, episodes: 7 }]),
            bulkInsertUserMedia: vi.fn().mockImplementation(async (rows: { mediaId: number }[]) => rows.map(({ mediaId }) => ({ mediaId }))),
        };
        const animeService = {
            findByApiIds: vi.fn().mockResolvedValue([]),
            findByNames: vi.fn().mockResolvedValue([]),
            getMediaEpsPerSeason: vi.fn().mockReturnValue([{ season: 1, episodes: 25 }]),
            bulkInsertUserMedia: vi.fn().mockImplementation(async (rows: { mediaId: number }[]) => rows.map(({ mediaId }) => ({ mediaId }))),
        };
        const tvProvider = {
            search: vi.fn(),
            classifyTvByApiId: vi.fn(),
            findTvByImdbId: vi.fn(async (imdbId: string) => imdbId === "tt0903747"
                ? [{ id: 1396, mediaType: MediaType.SERIES }]
                : [{ id: 1429, mediaType: MediaType.ANIME }]),
        };
        const seriesIngestion = { storeFromExternal: vi.fn().mockResolvedValue(10) };
        const animeIngestion = { storeFromExternal: vi.fn().mockResolvedValue(20) };

        const matcher = createTvMatcher(
            "tv",
            { series: seriesService as any, anime: animeService as any },
            tvProvider as any,
            { series: seriesIngestion as any, anime: animeIngestion as any },
        );

        const base = {
            jobId: 1, statusReason: null, matchedMediaId: null, externalApiId: null, externalApiSource: null,
            status: ImportItemStatus.PROCESSING, createdAt: "2024-01-01 00:00:00", updatedAt: "2024-01-01 00:00:00",
        };
        const items: ImportItemsSelect[] = [
            { ...base, id: 1, rowNumber: 1, mediaType: "tv", name: "Breaking Bad", releaseDate: "2008", payload: { imdbId: "tt0903747", status: Status.COMPLETED, rating: 10 } },
            { ...base, id: 2, rowNumber: 2, mediaType: "tv", name: "Attack on Titan", releaseDate: "2013", payload: { imdbId: "tt2560140", status: Status.COMPLETED, rating: 9 } },
        ];

        const outcomes: ImportItemOutcome[] = [];
        for await (const batch of matcher.match({ userId: 42, jobId: 1 }, items)) outcomes.push(...batch);

        expect(outcomes).toEqual([
            { itemId: 1, matchedMediaId: 10, mediaType: MediaType.SERIES, status: ImportItemStatus.COMPLETED },
            { itemId: 2, matchedMediaId: 20, mediaType: MediaType.ANIME, status: ImportItemStatus.COMPLETED },
        ]);
        expect(seriesService.bulkInsertUserMedia).toHaveBeenCalledWith([expect.objectContaining({ mediaId: 10, rating: 10, total: 7 })]);
        expect(animeService.bulkInsertUserMedia).toHaveBeenCalledWith([expect.objectContaining({ mediaId: 20, rating: 9, total: 25 })]);
    });
});


describe("external import batch resolution", () => {
    const sampleItems = [1, 2, 3, 4].map(id => ({
        id, jobId: 10, name: `Title ${id}`, mediaType: MediaType.MOVIES, payload: {},
    } as ImportItemsSelect));

    it("batches matches, skips, and item failures without losing later items", async () => {
        const resolveItem = vi.fn()
            .mockResolvedValueOnce({ mediaId: 100 })
            .mockResolvedValueOnce({ statusReason: "No match" })
            .mockRejectedValueOnce(new ProviderRequestError("Gone", { provider: "TMDB", statusCode: 410, kind: "item" }))
            .mockResolvedValueOnce({ mediaId: 400 });

        const batches = [];
        for await (const batch of resolveExternalBatches({ items: sampleItems, resolveItem, mediaLabel: "Movie", batchSize: 2 })) {
            batches.push(batch);
        }

        expect(batches).toEqual([
            {
                matched: [{ item: sampleItems[0], mediaId: 100 }],
                skipped: [{ itemId: 2, matchedMediaId: null, status: ImportItemStatus.SKIPPED, statusReason: "No match" }],
                failed: [],
            },
            {
                matched: [{ item: sampleItems[3], mediaId: 400 }],
                failed: [{ itemId: 3, matchedMediaId: null, status: ImportItemStatus.FAILED, statusReason: "API failed for this media" }],
                skipped: [],
            },
        ]);
    });

    it.each(["quota", "rate_limit", "unavailable", "access"] as const)("flushes pending results before propagating a provider %s error", async kind => {
        const error = new ProviderRequestError("Paused", { provider: "TMDB", statusCode: 429, kind });
        const resolveItem = vi.fn().mockResolvedValueOnce({ mediaId: 100 }).mockRejectedValueOnce(error);
        const iterator = resolveExternalBatches({ items: sampleItems, resolveItem, mediaLabel: "Movie", batchSize: 50 })[Symbol.asyncIterator]();

        expect(await iterator.next()).toMatchObject({ done: false, value: { matched: [{ item: sampleItems[0], mediaId: 100 }] } });
        await expect(iterator.next()).rejects.toBe(error);
        expect(resolveItem).toHaveBeenCalledTimes(2);
    });

    it("filters title/date candidates including Unix timestamps and multi-type filters", () => {
        const candidates = [
            { id: 1, itemType: MediaType.MOVIES, name: " Title ", date: "2024-02-01" },
            { id: 2, itemType: MediaType.MOVIES, name: "Title", date: "2023-02-01" },
            { id: 3, itemType: MediaType.MOVIES, name: "Different", date: "2024-02-01" },
            { id: 4, itemType: MediaType.BOOKS, name: "Different", date: "2024-02-01" },
            { id: 5, itemType: MediaType.MOVIES, name: "Title", date: null },
            { id: 6, itemType: MediaType.GAMES, name: "Hades", date: Math.floor(Date.UTC(2020, 8, 17) / 1000) },
            { id: 7, itemType: MediaType.ANIME, name: "Attack on Titan", date: "2013-04-07" },
        ] as ProviderSearchResult[];

        expect(filterImportCandidates(candidates, MediaType.MOVIES, "2024", "title").map(item => item.id)).toEqual([1]);
        expect(filterImportCandidates(candidates, MediaType.MOVIES, null, "title").map(item => item.id)).toEqual([1, 2, 5]);
        expect(filterImportCandidates(candidates, MediaType.BOOKS, "2024").map(item => item.id)).toEqual([4]);
        expect(filterImportCandidates(candidates, MediaType.GAMES, "2020", "hades").map(item => item.id)).toEqual([6]);
        expect(filterImportCandidates(candidates, [MediaType.SERIES, MediaType.ANIME], "2013", "attack on titan").map(item => item.id)).toEqual([7]);
    });
});


describe("import list batch writes", () => {
    const matches = [1, 2].map(id => ({ item: { id } as ImportItemsSelect, mediaId: id * 10 }));

    it("does not insert an empty batch", async () => {
        const insertRows = vi.fn();
        expect(await writeMatchedItems(42, [], (_userId, match) => match.mediaId, insertRows)).toEqual([]);
        expect(insertRows).not.toHaveBeenCalled();
    });

    it("validates the whole batch before writing any rows", async () => {
        const insertRows = vi.fn();
        const toRow = (_userId: number, match: { item: { id: number }; mediaId: number }) => {
            if (match.item.id === 2) throw new Error("Invalid row");
            return match.mediaId;
        };

        await expect(writeMatchedItems(42, matches, toRow, insertRows)).rejects.toThrow("Invalid row");
        expect(insertRows).not.toHaveBeenCalled();
    });

    it("reports completion only after the batch has been persisted and marks skipped conflicts as existing", async () => {
        let persist!: (rows: { mediaId: number }[]) => void;
        const insertRows = vi.fn(() => new Promise<{ mediaId: number }[]>(resolve => { persist = resolve; }));
        let completed = false;
        const result = writeMatchedItems(42, matches, (userId, { mediaId }) => ({ userId, mediaId }), insertRows)
            .then(outcomes => { completed = true; return outcomes; });

        await Promise.resolve();
        expect(completed).toBe(false);
        expect(insertRows).toHaveBeenCalledWith([{ userId: 42, mediaId: 10 }, { userId: 42, mediaId: 20 }]);
        persist([{ mediaId: 10 }]);
        expect(await result).toEqual([
            { itemId: 1, matchedMediaId: 10, status: ImportItemStatus.COMPLETED },
            { itemId: 2, matchedMediaId: 20, status: ImportItemStatus.EXISTING, statusReason: "Already in your list" },
        ]);
    });

    it("propagates insertion failures without reporting successful outcomes", async () => {
        const error = new Error("Insert failed");
        await expect(writeMatchedItems(42, matches, (_userId, match) => match.mediaId, vi.fn().mockRejectedValue(error)))
            .rejects.toBe(error);
    });
});
