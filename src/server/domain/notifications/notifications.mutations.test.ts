import {beforeEach, describe, expect, it, vi} from "bun:test";
import * as schema from "@/server/database/schema";
import {getActiveTestDb, setupTestDb} from "@/server/database/test-db";
import {MediaType, Status} from "@/shared/utils/enums";
import * as notificationMutations from "./notifications.mutations";


vi.mock("@/server/database/db", () => ({ getDb: () => getActiveTestDb() }));

describe("notifications", () => {
    const dbContext = setupTestDb();

    beforeEach(() => {
        dbContext.db.insert(schema.user).values({
            id: 1, name: "user", email: "user@example.com", emailVerified: true,
            createdAt: "2025-01-01 00:00:00", updatedAt: "2025-01-01 00:00:00",
        }).run();
    });

    it.each([MediaType.MOVIES, MediaType.SERIES, MediaType.GAMES])("avoids duplicates from overlapping %s runs and preserves new releases", (mediaType) => {
        const release = {
            userId: 1, mediaId: 1, mediaName: "Media", imageCover: "cover.jpg", status: Status.PLANNED,
            date: "2026-09-10", seasonToAir: 1, episodeToAir: 1, lastEpisode: 8,
        };

        notificationMutations.createMediaNotifications(mediaType, [release]);
        notificationMutations.createMediaNotifications(mediaType, [release]);
        expect(dbContext.db.select().from(schema.mediaNotifications).all()).toHaveLength(1);

        notificationMutations.createMediaNotifications(mediaType, [{ ...release, date: "2026-09-17", episodeToAir: 2 }]);
        expect(dbContext.db.select().from(schema.mediaNotifications).all()).toHaveLength(2);

        // SQLite timestamps have second precision; multiple releases can share a timestamp.
        dbContext.db.update(schema.mediaNotifications).set({ createdAt: "2026-09-07 12:00:00" }).run();
        notificationMutations.createMediaNotifications(mediaType, [{ ...release, date: "2026-09-17", episodeToAir: 2 }]);
        expect(dbContext.db.select().from(schema.mediaNotifications).all()).toHaveLength(2);
    });
});
