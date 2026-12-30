import {beforeEach, describe, expect, it, vi} from "bun:test";
import {Status} from "@/shared/utils/enums";
import {shiftDateInputValue, toDateInputValue} from "@/shared/utils/formatting/date";
import * as schema from "@/server/database/schema";
import {getActiveTestDb, setupTestDb} from "@/server/database/test-db";
import {moviesServerDefinition} from "@/server/domain/media/movies/movies.definition";
import {gamesServerDefinition} from "@/server/domain/media/games/games.definition";
import {createMediaReads} from "./media.reads";


vi.mock("@/server/database/db", () => ({ getDb: () => getActiveTestDb() }));


describe.each([moviesServerDefinition, gamesServerDefinition])("$identity.mediaType release calendar", definition => {
    const dbContext = setupTestDb();
    const mediaType = definition.identity.mediaType;
    const today = toDateInputValue(new Date(), { timeZone: "utc" });
    const yesterday = shiftDateInputValue(today, { days: -1 });
    const endDate = shiftDateInputValue(today, { days: 7 });
    const { mediaTable, listTable } = definition.persistence.tables;
    const reads = createMediaReads(definition);

    beforeEach(() => {
        const { db } = dbContext;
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

    it("limits results to the requested range and owner, with known dates and eligible statuses", () => {
        const items = reads.getReleaseCalendarMedia(1, { startDate: yesterday, endDate });
        expect(items.map(item => item.mediaId)).toEqual([1, 2, 9, 3]);
        expect(items.every(item => item.mediaType === mediaType)).toBe(true);
    });

});
