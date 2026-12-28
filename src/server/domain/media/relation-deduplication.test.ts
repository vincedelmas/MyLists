import {eq} from "drizzle-orm";
import Database from "bun:sqlite";
import * as schema from "@/server/database/schema";
import {createDrizzleClient, migrateDatabase} from "@/server/database/sqlite";
import type {SQLiteBunDatabase} from "drizzle-orm/bun-sqlite";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {seriesServerDefinition} from "@/server/media-definitions/tv.definition";
import {animeServerDefinition} from "@/server/media-definitions/tv.definition";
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


const dbContext = vi.hoisted(() => ({ db: undefined as any }));


vi.mock("@/server/database/async-storage", () => ({
    getDbClient: () => dbContext.db,
}));


const { createGamesReads } = await import("@/server/domain/media/games/games.reads");
const { createGamesMutations } = await import("@/server/domain/media/games/games.mutations");
const { createTvReads } = await import("@/server/domain/media/tv/tv.reads");
const { createTvMutations } = await import("@/server/domain/media/tv/tv.mutations");
const { createMoviesReads } = await import("@/server/domain/media/movies/movies.reads");
const { createBooksReads } = await import("@/server/domain/media/books/books.reads");
const { createMangaReads } = await import("@/server/domain/media/manga/manga.reads");


describe("media relation deduplication", () => {
    let sqlite: Database;
    let db: SQLiteBunDatabase;

    beforeEach(async () => {
        sqlite = new Database(":memory:");
        db = createDrizzleClient(sqlite);
        dbContext.db = db;

        migrateDatabase(db, { migrationsFolder: "./drizzle" });
        sqlite.run("PRAGMA foreign_keys = ON");

        await db.insert(games).values({
            id: 6651,
            apiId: 11597,
            name: "Poly Bridge",
            imageCover: "poly-bridge.jpg",
        });
        await db.insert(series).values({
            id: 6358,
            apiId: 110492,
            name: "Series",
            duration: 45,
            totalSeasons: 2,
            totalEpisodes: 16,
            imageCover: "series.jpg",
        });
        db.insert(schema.anime).values({ id: 1, apiId: 1, name: "Anime", duration: 24, totalSeasons: 1, totalEpisodes: 12, imageCover: "anime.jpg" }).run();
        db.insert(schema.movies).values({ id: 1, apiId: 1, name: "Movie", duration: 90, imageCover: "movie.jpg" }).run();
        db.insert(schema.books).values({ id: 1, apiId: "book", name: "Book", pages: 100, imageCover: "book.jpg" }).run();
        db.insert(schema.manga).values({ id: 1, apiId: 1, name: "Manga", imageCover: "manga.jpg" }).run();
    });

    afterEach(() => {
        sqlite.close();
        dbContext.db = undefined;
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
        db.insert(seriesActors).values([{ mediaId: 6358, name: "Actor A" }, { mediaId: 6358, name: "Actor B" }]).run();
        db.insert(seriesGenre).values([{ mediaId: 6358, name: "Drama" }, { mediaId: 6358, name: "Comedy" }]).run();
        db.insert(seriesNetwork).values([{ mediaId: 6358, name: "Network A" }, { mediaId: 6358, name: "Network B" }]).run();
        db.insert(seriesEpisodesPerSeason).values([{ mediaId: 6358, season: 2, episodes: 8 }, { mediaId: 6358, season: 1, episodes: 10 }]).run();

        expect(createTvReads(seriesServerDefinition).findAllAssociatedDetails(6358)).toMatchObject({
            actors: [{ name: "Actor A" }, { name: "Actor B" }],
            genres: [{ name: "Drama" }, { name: "Comedy" }],
            networks: [{ name: "Network A" }, { name: "Network B" }],
            epsPerSeason: [{ season: 1, episodes: 10 }, { season: 2, episodes: 8 }],
        });
    });

    it("preserves named relations across books, manga and movies", () => {
        db.insert(schema.booksAuthors).values({ mediaId: 1, name: "Book Author" }).run();
        db.insert(schema.booksGenre).values({ mediaId: 1, name: "Fiction" }).run();
        db.insert(schema.mangaAuthors).values({ mediaId: 1, name: "Manga Author" }).run();
        db.insert(schema.mangaGenre).values({ mediaId: 1, name: "Adventure" }).run();
        db.insert(schema.moviesActors).values({ mediaId: 1, name: "Movie Actor" }).run();
        db.insert(schema.moviesGenre).values({ mediaId: 1, name: "Thriller" }).run();

        expect(createBooksReads().findAllAssociatedDetails(1)).toMatchObject({ authors: [{ name: "Book Author" }], genres: [{ name: "Fiction" }] });
        expect(createMangaReads().findAllAssociatedDetails(1)).toMatchObject({ authors: [{ name: "Manga Author" }], genres: [{ name: "Adventure" }] });
        expect(createMoviesReads().findAllAssociatedDetails(1)).toMatchObject({ actors: [{ name: "Movie Actor" }], genres: [{ name: "Thriller" }] });
    });

    it("keeps game and movie collections scoped, ordered and excluding the current media", () => {
        db.update(games).set({ collectionId: 10 }).where(eq(games.id, 6651)).run();
        db.update(schema.movies).set({ collectionId: 10 }).where(eq(schema.movies.id, 1)).run();
        const related = [
            { id: 2, apiId: 2, name: "Later", imageCover: "later.jpg", collectionId: 10, releaseDate: "2025-01-01" },
            { id: 3, apiId: 3, name: "Earlier", imageCover: "earlier.jpg", collectionId: 10, releaseDate: "2020-01-01" },
            { id: 4, apiId: 4, name: "Unrelated", imageCover: "other.jpg", collectionId: 20, releaseDate: "2010-01-01" },
        ];
        db.insert(games).values(related).run();
        db.insert(schema.movies).values(related.map(item => ({ ...item, duration: 90 }))).run();

        const game = createGamesReads().findAllAssociatedDetails(6651);
        const movie = createMoviesReads().findAllAssociatedDetails(1);
        for (const details of [game, movie]) {
            expect(details?.collection).toMatchObject([
                { mediaId: 3, mediaName: "Earlier", mediaCover: expect.stringContaining("earlier.jpg") },
                { mediaId: 2, mediaName: "Later", mediaCover: expect.stringContaining("later.jpg") },
            ]);
        }
    });

    it("refreshes a game when every relation payload contains duplicates", async () => {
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

        await expect(db.select().from(gamesCompanies).where(eq(gamesCompanies.mediaId, 6651)))
            .resolves.toHaveLength(1);
        await expect(db.select().from(gamesPlatforms).where(eq(gamesPlatforms.mediaId, 6651)))
            .resolves.toHaveLength(1);
        await expect(db.select().from(gamesGenre).where(eq(gamesGenre.mediaId, 6651)))
            .resolves.toHaveLength(1);
        expect(reads.findAllAssociatedDetails(6651)).toMatchObject({
            companies: [{ name: "Dry Cactus", developer: 1, publisher: 1 }],
            genres: [{ name: "Puzzle" }],
            platforms: [{ name: "PC" }],
        });
    });

    it("refreshes a series when actor and other relation payloads contain duplicates", async () => {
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

        await expect(db.select().from(seriesActors).where(eq(seriesActors.mediaId, 6358)))
            .resolves.toHaveLength(1);
        await expect(db.select().from(seriesGenre).where(eq(seriesGenre.mediaId, 6358)))
            .resolves.toHaveLength(1);
        await expect(db.select().from(seriesNetwork).where(eq(seriesNetwork.mediaId, 6358)))
            .resolves.toHaveLength(1);
        await expect(db.select().from(seriesEpisodesPerSeason).where(eq(seriesEpisodesPerSeason.mediaId, 6358)))
            .resolves.toHaveLength(1);
    });
});
