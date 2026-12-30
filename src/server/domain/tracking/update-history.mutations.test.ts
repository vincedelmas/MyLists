import {beforeEach, describe, expect, it, vi} from "bun:test";
import {MediaType, UpdateType} from "@/shared/utils/enums";
import * as schema from "@/server/database/schema";
import {getActiveTestDb, setupTestDb} from "@/server/database/test-db";
import * as updateHistoryReads from "./update-history.reads";
import * as updateHistoryMutations from "./update-history.mutations";


vi.mock("@/server/database/db", () => ({ getDb: () => getActiveTestDb() }));

describe("update history", () => {
    const dbContext = setupTestDb();

    beforeEach(() => {
        const { db } = dbContext;

        db.insert(schema.user).values({
            id: 1, name: "activity-user", email: "activity@example.com", emailVerified: true,
            createdAt: "2026-01-01 00:00:00", updatedAt: "2026-01-01 00:00:00",
        }).run();
        db.insert(schema.userMediaSettings).values({ userId: 1, mediaType: MediaType.MOVIES, active: true }).run();
    });

    const logProgress = (oldValue: unknown, newValue: unknown, options: { timestamp?: string; mediaId?: number; updateType?: UpdateType } = {}) => {
        updateHistoryMutations.logUpdate({
            userId: 1,
            mediaType: MediaType.SERIES,
            media: { id: options.mediaId ?? 1, name: "Series" },
            updateType: options.updateType ?? UpdateType.TV,
            timestamp: options.timestamp,
            payload: { old_value: oldValue, new_value: newValue },
        });
    };
    const history = () => updateHistoryReads.getUserMediaHistory(1, MediaType.SERIES, 1);

    it("retains the original episode across eight consecutive updates", () => {
        for (let episode = 4; episode < 12; episode++) logProgress([2, episode], [2, episode + 1]);
        expect(history()).toHaveLength(1);
        expect(history()[0].payload).toEqual({ old_value: [2, 4], new_value: [2, 12] });
    });

    it("starts a new entry outside the grouping window or after a discontinuous change", () => {
        logProgress([2, 4], [2, 5], { timestamp: "2020-01-01 12:00:00" });
        logProgress([2, 5], [2, 6]);
        logProgress([2, 10], [2, 12]);
        expect(history()).toHaveLength(3);
    });

    it("keeps separate backdated edits and removes a correction back to the original position", () => {
        logProgress([2, 4], [2, 5]);
        logProgress([2, 5], [2, 4]);
        expect(history()).toHaveLength(0);
        logProgress([2, 4], [2, 5], { timestamp: "2020-01-01 12:00:00" });
        logProgress([2, 5], [2, 6], { timestamp: "2020-01-01 12:00:00" });
        expect(history()).toHaveLength(2);
    });

});
