import {eq} from "drizzle-orm";
import * as schema from "@/server/database/schema";
import {beforeEach, describe, expect, it, vi} from "bun:test";
import {animeServerDefinition, seriesServerDefinition} from "@/server/media-definitions/tv.definition";
import {getActiveTestDb, setupTestDb} from "@/server/database/test-db";
import {createGamesReads} from "@/server/domain/media/games/games.reads";
import {createGamesMutations} from "@/server/domain/media/games/games.mutations";
import {createTvReads} from "@/server/domain/media/tv/tv.reads";
import {createTvMutations} from "@/server/domain/media/tv/tv.mutations";
import {createMoviesReads} from "@/server/domain/media/movies/movies.reads";
import {createBooksReads} from "@/server/domain/media/books/books.reads";
import {createMangaReads} from "@/server/domain/media/manga/manga.reads";
import {
    games,
    gamesCompanies,
    gamesGenre,
    gamesPlatforms,
    series,
    seriesActors,
    seriesEpisodesPerSeason,
    seriesGenre,
    seriesNetwork,
} from "@/server/database/schema";


vi.mock("@/server/database/db", () => ({ getDb: () => getActiveTestDb() }));


describe("media relation deduplication", () => {
    const testDb = setupTestDb();

    beforeEach(() => {
        testDb.db.insert(games).values({
            id: 6651,
            apiId: 11597,
            name: "Poly Bridge",
            imageCover: "poly-bridge.jpg",
        }).run();
        testDb.db.insert(series).values({
            id: 6358,
            apiId: 110492,
            name: "Series",
            duration: 45,
            totalSeasons: 2,
            totalEpisodes: 16,
            imageCover: "series.jpg",
        }).run();
        testDb.db.insert(schema.anime).values({ id: 1, apiId: 1, name: "Anime", duration: 24, totalSeasons: 1, totalEpisodes: 12, imageCover: "anime.jpg" }).run();
        testDb.db.insert(schema.movies).values({ id: 1, apiId: 1, name: "Movie", duration: 90, imageCover: "movie.jpg" }).run();
        testDb.db.insert(schema.books).values({ id: 1, apiId: "book", name: "Book", pages: 100, imageCover: "book.jpg" }).run();
        testDb.db.insert(schema.manga).values({ id: 1, apiId: 1, name: "Manga", imageCover: "manga.jpg" }).run();
    });

    it.each([
        { name: "games", create: createGamesReads, id: 6651, fields: ["genres", "companies", "platforms", "collection"] },
        { name: "series", create: () => createTvReads(seriesServerDefinition), id: 6358, fields: ["actors", "genres", "networks", "epsPerSeason"] },
        { name: "anime", create: () => createTvReads(animeServerDefinition), id: 1, fields: ["actors", "genres", "networks", "epsPerSeason"] },
        { name: "movies", create: createMoviesReads, id: 1, fields: ["actors", "genres", "collection"] },
        { name: "books", create: createBooksReads, id: 1, fields: ["authors", "genres"] },
        { name: "manga", create: createMangaReads, id: 1, fields: ["authors", "genres"] },
    ])("returns empty relation arrays and no phantom missing record for $name", ({ create, id, fields }) => {
        const reads = create();
        expect(reads.findAllAssociatedDetails(id))
            .toMatchObject(Object.fromEntries(fields.map(field => [field, []])));
        expect(reads.findAllAssociatedDetails(999999)).toBeUndefined();
    });

    it("returns independent TV relations and seasons in numeric order", () => {
        testDb.db.insert(seriesActors).values([{ mediaId: 6358, name: "Actor A" }, { mediaId: 6358, name: "Actor B" }]).run();
        testDb.db.insert(seriesGenre).values([{ mediaId: 6358, name: "Drama" }, { mediaId: 6358, name: "Comedy" }]).run();
        testDb.db.insert(seriesNetwork).values([{ mediaId: 6358, name: "Network A" }, { mediaId: 6358, name: "Network B" }]).run();
        testDb.db.insert(seriesEpisodesPerSeason).values([{ mediaId: 6358, season: 2, episodes: 8 }, { mediaId: 6358, season: 1, episodes: 10 }]).run();

        expect(createTvReads(seriesServerDefinition).findAllAssociatedDetails(6358)).toMatchObject({
            actors: [{ name: "Actor A" }, { name: "Actor B" }],
            genres: [{ name: "Drama" }, { name: "Comedy" }],
            networks: [{ name: "Network A" }, { name: "Network B" }],
            epsPerSeason: [{ season: 1, episodes: 10 }, { season: 2, episodes: 8 }],
        });
    });

    it("preserves named relations across books, manga and movies", () => {
        testDb.db.insert(schema.booksAuthors).values({ mediaId: 1, name: "Book Author" }).run();
        testDb.db.insert(schema.booksGenre).values({ mediaId: 1, name: "Fiction" }).run();
        testDb.db.insert(schema.mangaAuthors).values({ mediaId: 1, name: "Manga Author" }).run();
        testDb.db.insert(schema.mangaGenre).values({ mediaId: 1, name: "Adventure" }).run();
        testDb.db.insert(schema.moviesActors).values({ mediaId: 1, name: "Movie Actor" }).run();
        testDb.db.insert(schema.moviesGenre).values({ mediaId: 1, name: "Thriller" }).run();

        expect(createBooksReads().findAllAssociatedDetails(1)).toMatchObject({ authors: [{ name: "Book Author" }], genres: [{ name: "Fiction" }] });
        expect(createMangaReads().findAllAssociatedDetails(1)).toMatchObject({ authors: [{ name: "Manga Author" }], genres: [{ name: "Adventure" }] });
        expect(createMoviesReads().findAllAssociatedDetails(1)).toMatchObject({ actors: [{ name: "Movie Actor" }], genres: [{ name: "Thriller" }] });
    });

    it("keeps game and movie collections scoped, ordered and excluding the current media", () => {
        testDb.db.update(games).set({ collectionId: 10 }).where(eq(games.id, 6651)).run();
        testDb.db.update(schema.movies).set({ collectionId: 10 }).where(eq(schema.movies.id, 1)).run();
        const related = [
            { id: 2, apiId: 2, name: "Later", imageCover: "later.jpg", collectionId: 10, releaseDate: "2025-01-01" },
            { id: 3, apiId: 3, name: "Earlier", imageCover: "earlier.jpg", collectionId: 10, releaseDate: "2020-01-01" },
            { id: 4, apiId: 4, name: "Unrelated", imageCover: "other.jpg", collectionId: 20, releaseDate: "2010-01-01" },
        ];
        testDb.db.insert(games).values(related).run();
        testDb.db.insert(schema.movies).values(related.map(item => ({ ...item, duration: 90 }))).run();

        const game = createGamesReads().findAllAssociatedDetails(6651);
        const movie = createMoviesReads().findAllAssociatedDetails(1);
        for (const details of [game, movie]) {
            expect(details?.collection).toMatchObject([
                { mediaId: 3, mediaName: "Earlier", mediaCover: expect.stringContaining("earlier.jpg") },
                { mediaId: 2, mediaName: "Later", mediaCover: expect.stringContaining("later.jpg") },
            ]);
        }
    });

    it("refreshes a game when every relation payload contains duplicates", () => {
        const reads = createGamesReads();
        const mutations = createGamesMutations(reads);
        const duplicateCompany = { name: "Dry Cactus", developer: true, publisher: true };
        const details = {
            mediaData: {
                apiId: 11597,
                name: "Poly Bridge",
                imageCover: "poly-bridge.jpg",
            },
            companiesData: [duplicateCompany, duplicateCompany],
            platformsData: [{ name: "PC" }, { name: "PC" }],
            genresData: [{ name: "Puzzle" }, { name: "Puzzle" }],
        };

        mutations.updateMediaWithDetails(details);
        mutations.storeMediaWithDetails(details);

        expect(testDb.db.select().from(gamesCompanies).where(eq(gamesCompanies.mediaId, 6651)).all()).toHaveLength(1);
        expect(testDb.db.select().from(gamesPlatforms).where(eq(gamesPlatforms.mediaId, 6651)).all()).toHaveLength(1);
        expect(testDb.db.select().from(gamesGenre).where(eq(gamesGenre.mediaId, 6651)).all()).toHaveLength(1);
        expect(reads.findAllAssociatedDetails(6651)).toMatchObject({
            companies: [{ name: "Dry Cactus", developer: 1, publisher: 1 }],
            genres: [{ name: "Puzzle" }],
            platforms: [{ name: "PC" }],
        });
    });

    it("refreshes a series when actor and other relation payloads contain duplicates", () => {
        const reads = createTvReads(seriesServerDefinition);
        const mutations = createTvMutations(reads, seriesServerDefinition);
        const details = {
            mediaData: {
                apiId: 110492,
                name: "Series",
                duration: 45,
                totalSeasons: 2,
                totalEpisodes: 16,
                imageCover: "series.jpg",
            },
            actorsData: [{ name: "Actor" }, { name: "Actor" }],
            genresData: [{ name: "Drama" }, { name: "Drama" }],
            networkData: [{ name: "Network" }, { name: "Network" }],
            seasonsData: [
                { season: 1, episodes: 8 },
                { season: 1, episodes: 8 },
            ],
        };

        mutations.updateMediaWithDetails(details);
        mutations.storeMediaWithDetails(details);

        expect(testDb.db.select().from(seriesActors).where(eq(seriesActors.mediaId, 6358)).all()).toHaveLength(1);
        expect(testDb.db.select().from(seriesGenre).where(eq(seriesGenre.mediaId, 6358)).all()).toHaveLength(1);
        expect(testDb.db.select().from(seriesNetwork).where(eq(seriesNetwork.mediaId, 6358)).all()).toHaveLength(1);
        expect(testDb.db.select().from(seriesEpisodesPerSeason).where(eq(seriesEpisodesPerSeason.mediaId, 6358)).all()).toHaveLength(1);
    });
});
