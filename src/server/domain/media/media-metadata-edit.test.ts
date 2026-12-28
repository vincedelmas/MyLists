import {getMediaDefinition} from "@/shared/media-definitions/definition.registry";
import Database from "bun:sqlite";
import {eq} from "drizzle-orm";
import {MediaType} from "@/shared/utils/enums";
import {createMediaEditPayloadSchema} from "@/shared/schemas/media-details.schema";
import * as schema from "@/server/database/schema";
import {createDrizzleClient, migrateDatabase} from "@/server/database/sqlite";
import type {SQLiteBunDatabase} from "drizzle-orm/bun-sqlite";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {animeServerDefinition} from "@/server/media-definitions/tv.definition";
import {seriesServerDefinition} from "@/server/media-definitions/tv.definition";


const dbContext = vi.hoisted(() => ({ db: undefined as any }));

vi.mock("@/server/database/db", () => ({
    get db() {
        return dbContext.db;
    },
}));
vi.mock("@/server/core/images/image-saver", () => ({ saveImageFromUrl: vi.fn().mockResolvedValue("updated.jpg") }));

const { createMoviesReads } = await import("@/server/domain/media/movies/movies.reads");
const { createMoviesMutations } = await import("@/server/domain/media/movies/movies.mutations");
const { createGamesReads } = await import("@/server/domain/media/games/games.reads");
const { createGamesMutations } = await import("@/server/domain/media/games/games.mutations");
const { createBooksReads } = await import("@/server/domain/media/books/books.reads");
const { createBooksMutations } = await import("@/server/domain/media/books/books.mutations");
const { createMangaReads } = await import("@/server/domain/media/manga/manga.reads");
const { createMangaMutations } = await import("@/server/domain/media/manga/manga.mutations");
const { createTvReads } = await import("@/server/domain/media/tv/tv.reads");
const { createTvMutations } = await import("@/server/domain/media/tv/tv.mutations");
const { saveImageFromUrl } = await import("@/server/core/images/image-saver");
const { mangaServerDefinition } = await import("@/server/media-definitions/manga.definition");
const { booksServerDefinition } = await import("@/server/media-definitions/books.definition");

const buildPair = <TReads, TMutations>(reads: TReads, createMutations: (reads: TReads) => TMutations) => ({
    reads,
    mutations: createMutations(reads),
});

const modules = {
    [MediaType.MOVIES]: buildPair(createMoviesReads(), createMoviesMutations),
    [MediaType.GAMES]: buildPair(createGamesReads(), createGamesMutations),
    [MediaType.BOOKS]: buildPair(createBooksReads(), createBooksMutations),
    [MediaType.MANGA]: buildPair(createMangaReads(), createMangaMutations),
    [MediaType.SERIES]: buildPair(createTvReads(seriesServerDefinition), reads => createTvMutations(reads, seriesServerDefinition)),
    [MediaType.ANIME]: buildPair(createTvReads(animeServerDefinition), reads => createTvMutations(reads, animeServerDefinition)),
};


describe("validated metadata edits", () => {
    let sqlite: Database;
    let db: SQLiteBunDatabase;

    beforeEach(async () => {
        vi.clearAllMocks();
        sqlite = new Database(":memory:");
        db = createDrizzleClient(sqlite);
        dbContext.db = db;
        migrateDatabase(db, { migrationsFolder: "./drizzle" });
        sqlite.run("PRAGMA foreign_keys = ON");

        const media = { id: 1, apiId: 100, name: "Original", imageCover: "original.jpg" };
        await db.insert(schema.movies).values({ ...media, duration: 120 });
        await db.insert(schema.games).values(media);
        await db.insert(schema.books).values({ ...media, apiId: "book-100", pages: 250 });
        await db.insert(schema.manga).values({ ...media, chapters: 50 });
        await db.insert(schema.series).values({ ...media, duration: 45, totalSeasons: 1, totalEpisodes: 10 });
        await db.insert(schema.anime).values({ ...media, duration: 24, totalSeasons: 1, totalEpisodes: 12 });
    });

    afterEach(() => {
        sqlite.close();
        dbContext.db = undefined;
    });

    it.each(Object.values(MediaType))("updates only submitted fields for %s", async (mediaType) => {
        const mod = modules[mediaType];
        const before = mod.reads.findById(1)!;
        const payload = Object.freeze(getMediaDefinition(mediaType).metadataSchema.parse({ name: "Updated", lockStatus: "false" }));

        await mod.mutations.updateMediaEditableFields(1, payload as any);

        expect(mod.reads.findById(1)).toEqual({ ...before, name: "Updated", lockStatus: false, lastApiUpdate: expect.any(String) });
        expect(saveImageFromUrl).not.toHaveBeenCalled();
    });

    it("uses the definition for form order and rejects disabled scalar, cover and relation edits before side effects", async () => {
        const definition = {
            ...mangaServerDefinition,
            service: { ...mangaServerDefinition.service, editableFields: ["publishers", "name"] as const },
        };
        const reads = createMangaReads(definition as any);
        const mutations = createMangaMutations(reads, definition as any);
        await db.insert(schema.mangaGenre).values({ mediaId: 1, name: "Drama" });
        const before = reads.findById(1);
        const { fields, editableFields } = reads.getMediaEditableFields(1);
        expect(Object.keys(fields)).toEqual(["publishers", "name"]);
        expect(editableFields).toEqual(["publishers", "name"]);

        const formSchema = createMediaEditPayloadSchema(MediaType.MANGA, editableFields);
        expect(formSchema.safeParse(fields).success).toBe(true);
        for (const payload of [{ chapters: 60 }, { genres: [] }, { imageCover: "https://example.com/cover.jpg" }]) {
            // The value is valid, but the definition no longer permits editing it.
            expect(getMediaDefinition(MediaType.MANGA).metadataSchema.safeParse(payload).success).toBe(true);
            expect(formSchema.safeParse(payload).success).toBe(false);
            await expect(mutations.updateMediaEditableFields(1, { name: "Must not be saved", ...payload })).rejects.toThrow();
        }
        expect(reads.findById(1)).toEqual(before);
        expect(db.select({ name: schema.mangaGenre.name }).from(schema.mangaGenre).all()).toEqual([{ name: "Drama" }]);
        expect(saveImageFromUrl).not.toHaveBeenCalled();
    });

    it("does not expose or accept book authors when disabled in the definition", async () => {
        const definition = {
            ...booksServerDefinition,
            service: {
                ...booksServerDefinition.service,
                editableFields: booksServerDefinition.service.editableFields.filter(field => field !== "authors"),
            },
        };
        const reads = createBooksReads(definition);
        const mutations = createBooksMutations(reads, definition);
        await db.insert(schema.booksAuthors).values({ mediaId: 1, name: "Original author" });
        const { fields, editableFields } = reads.getMediaEditableFields(1);
        expect(fields).not.toHaveProperty("authors");
        expect(editableFields).not.toContain("authors");
        await expect(mutations.updateMediaEditableFields(1, { authors: "" })).rejects.toThrow();
        expect(db.select({ name: schema.booksAuthors.name }).from(schema.booksAuthors).all()).toEqual([{ name: "Original author" }]);
    });

    it("applies independent series and anime definitions despite shared validators", async () => {
        const definition = {
            ...animeServerDefinition,
            service: {
                ...animeServerDefinition.service,
                editableFields: animeServerDefinition.service.editableFields.filter(field => field !== "duration"),
            },
        };
        const reads = createTvReads(definition);
        const mutations = createTvMutations(reads, definition);
        expect(reads.getMediaEditableFields(1).fields).not.toHaveProperty("duration");
        await expect(mutations.updateMediaEditableFields(1, { duration: 30 })).rejects.toThrow();
        await modules[MediaType.SERIES].mutations.updateMediaEditableFields(1, { duration: 60 });
        expect(reads.findById(1)?.duration).toBe(24);
        expect(modules[MediaType.SERIES].reads.findById(1)?.duration).toBe(60);
    });

    it("preserves omitted book authors and replaces or clears explicit authors", async () => {
        await db.insert(schema.booksAuthors).values({ mediaId: 1, name: "Original author" });
        const books = modules[MediaType.BOOKS];
        await books.mutations.updateMediaEditableFields(1, { pages: 300 });
        expect(db.select().from(schema.booksAuthors).all()).toMatchObject([{ name: "Original author" }]);

        await books.mutations.updateMediaEditableFields(1, { authors: " Author A,Author A,Author B " });
        expect(db.select({ name: schema.booksAuthors.name }).from(schema.booksAuthors).all()).toEqual([{ name: "Author A" }, { name: "Author B" }]);

        await books.mutations.updateMediaEditableFields(1, { authors: "" });
        expect(db.select().from(schema.booksAuthors).all()).toEqual([]);
        expect(books.reads.findById(1)?.pages).toBe(300);
    });

    it("preserves omitted manga genres and deduplicates or clears explicit genres", async () => {
        await db.insert(schema.mangaGenre).values({ mediaId: 1, name: "Original genre" });
        const manga = modules[MediaType.MANGA];
        await manga.mutations.updateMediaEditableFields(1, { chapters: 100 });
        expect(db.select().from(schema.mangaGenre).all()).toMatchObject([{ name: "Original genre" }]);

        const payload = getMediaDefinition(MediaType.MANGA).metadataSchema.parse({ genres: ["Drama", { name: "Drama" }, "Action"] });
        await manga.mutations.updateMediaEditableFields(1, payload);
        expect(db.select({ name: schema.mangaGenre.name }).from(schema.mangaGenre).where(eq(schema.mangaGenre.mediaId, 1)).orderBy(schema.mangaGenre.name).all())
            .toEqual([{ name: "Action" }, { name: "Drama" }]);

        await manga.mutations.updateMediaEditableFields(1, { genres: [] });
        expect(db.select().from(schema.mangaGenre).all()).toEqual([]);
        expect(manga.reads.findById(1)?.chapters).toBe(100);
    });
});
