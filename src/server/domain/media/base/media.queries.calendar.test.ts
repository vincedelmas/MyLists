import Database from "bun:sqlite";
import {createDrizzleClient, migrateDatabase} from "@/server/database/sqlite";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {Status} from "@/shared/utils/enums";
import {shiftDateInputValue, toDateInputValue} from "@/shared/utils/formatting/date";
import * as schema from "@/server/database/schema";
import {moviesServerDefinition} from "@/server/media-definitions/movies.definition";
import {gamesServerDefinition} from "@/server/media-definitions/games.definition";


const dbContext = vi.hoisted(() => ({ db: undefined as any }));
vi.mock("@/server/database/db", () => ({ get db() { return dbContext.db; } }));

const { createMediaQueries } = await import("./media.queries");


describe.each([moviesServerDefinition, gamesServerDefinition])("$identity.mediaType release calendar", definition => {
    let sqlite: Database;
    const mediaType = definition.identity.mediaType;
    const today = toDateInputValue(new Date(), { timeZone: "utc" });
    const yesterday = shiftDateInputValue(today, { days: -1 });
    const endDate = shiftDateInputValue(today, { days: 7 });
    const { mediaTable, listTable } = definition.repository.tables;
    const repository = createMediaQueries(definition);

    beforeEach(() => {
        sqlite = new Database(":memory:");
        const db = createDrizzleClient(sqlite);
        dbContext.db = db;
        migrateDatabase(db, { migrationsFolder: "./drizzle" });
        sqlite.run("PRAGMA foreign_keys = ON");
        db.insert(schema.user).values([1, 2].map(id => ({
            id, name: `calendar-${id}`, email: `calendar-${id}@example.com`, emailVerified: true,
            createdAt: "2026-01-01 00:00:00", updatedAt: "2026-01-01 00:00:00",
        }))).run();

        const dates = [yesterday, today, endDate, shiftDateInputValue(endDate, { days: 1 }), null, today, today, today, today];
        db.insert(mediaTable).values(dates.map((date, index) => ({
            id: index + 1, apiId: index + 1, name: `Calendar item ${index + 1}`, imageCover: "cover.jpg", duration: 30,
            releaseDate: date,
        }))).run();
        db.insert(listTable).values([1, 2, 3, 4, 5, 6, 7, 9].map(mediaId => ({
            userId: mediaId === 7 ? 2 : 1,
            mediaId,
            status: mediaId === 6 ? Status.DROPPED : mediaId === 9 ? Status.ON_HOLD : Status.COMPLETED,
        }))).run();
    });

    afterEach(() => {
        sqlite.close();
        dbContext.db = undefined;
    });

it("limits results to the requested range and owner, with known dates and eligible statuses", async () => {
        const items = await repository.getReleaseCalendarMedia(1, { startDate: yesterday, endDate });
        expect(items.map(item => item.mediaId)).toEqual([1, 2, 9, 3]);
        expect(items.every(item => item.mediaType === mediaType)).toBe(true);
    });

});
