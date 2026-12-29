import {describe, expect, it, vi} from "bun:test";
import {getActiveTestDb, setupTestDb} from "@/server/database/test-db";
import {animeServerDefinition, seriesServerDefinition} from "@/server/media-definitions/tv.definition";
import {createMoviesReads} from "./movies/movies.reads";
import {createGamesReads} from "./games/games.reads";
import {createMangaReads} from "./manga/manga.reads";
import {createTvReads} from "./tv/tv.reads";


vi.mock("@/server/database/db", () => ({ getDb: () => getActiveTestDb() }));

const mediaReads = {
    movies: createMoviesReads(),
    games: createGamesReads(),
    manga: createMangaReads(),
    series: createTvReads(seriesServerDefinition),
    anime: createTvReads(animeServerDefinition),
};


describe("media lock defaults", () => {
    const dbContext = setupTestDb();

    it.each([
        ["movies", ", duration", ", 120"],
        ["games", "", ""],
        ["manga", "", ""],
        ["books", ", pages", ", 250"],
        ["series", ", duration, total_seasons, total_episodes", ", 45, 1, 10"],
        ["anime", ", duration, total_seasons, total_episodes", ", 24, 1, 12"],
    ] as const)("defaults imported %s to unlocked", (kind, columns, values) => {
        // Provider imports omit lock_status. Once stale, these rows must be eligible for refresh.
        dbContext.sqlite.run(`INSERT INTO ${kind} (id, api_id, name, image_cover, last_api_update${columns})
            VALUES (1, 1, 'Imported title', 'cover.jpg', '2000-01-01 00:00:00'${values}),
                   (2, 2, 'Fresh title', 'cover.jpg', CURRENT_TIMESTAMP${values})`);
        expect(dbContext.sqlite.query(`SELECT lock_status FROM ${kind} WHERE id = 1`).get()).toEqual({ lock_status: 0 });
        expect(() => dbContext.sqlite.run(`UPDATE ${kind} SET lock_status = NULL WHERE id = 1`)).toThrow(/NOT NULL/);
        if (kind !== "books") {
            const candidates = mediaReads[kind].getMediaIdsToBeRefreshed([1, 2]);
            expect(candidates).toEqual([1]);
        }
    });
});
