import {and, eq, ne, sql} from "drizzle-orm";
import {beforeEach, describe, expect, it, vi} from "bun:test";
import * as schema from "@/server/database/schema";
import {getActiveTestDb, setupTestDb} from "@/server/database/test-db";
import {MediaType, Status} from "@/shared/utils/enums";
import {createMediaReads} from "./media.reads";
import {createTvReads} from "@/server/domain/media/tv/tv.reads";
import {createGamesReads} from "@/server/domain/media/games/games.reads";
import {createGamesMutations} from "@/server/domain/media/games/games.mutations";
import {animeServerDefinition, seriesServerDefinition} from "@/server/domain/media/tv/tv.definition";
import {moviesServerDefinition} from "@/server/domain/media/movies/movies.definition";
import {gamesServerDefinition} from "@/server/domain/media/games/games.definition";
import {ALL_MEDIA_TYPES} from "@/shared/media-definitions/definition.registry";
import * as statsMutations from "@/server/domain/stats/stats.mutations";
import {createMediaNotificationsTask} from "@/server/tasks/definitions/create-media-notifications.task";
import type {TaskContext} from "@/server/tasks/task-context";


vi.mock("@/server/database/db", () => ({ getDb: () => getActiveTestDb() }));


describe.each([MediaType.SERIES, MediaType.ANIME, MediaType.MOVIES, MediaType.GAMES])("%s release notification preferences", mediaType => {
    const dbContext = setupTestDb();
    const definition = mediaType === MediaType.SERIES ? seriesServerDefinition : animeServerDefinition;
    const { mediaTable, listTable } = mediaType === MediaType.GAMES ? gamesServerDefinition.persistence.tables
        : mediaType === MediaType.MOVIES ? moviesServerDefinition.persistence.tables : definition.persistence.tables;
    const reads = mediaType === MediaType.GAMES ? createGamesReads()
        : mediaType === MediaType.MOVIES ? createMediaReads(moviesServerDefinition) : createTvReads(definition);

    beforeEach(() => {
        const { db } = dbContext;
        for (const id of [1, 2]) {
            db.insert(schema.user).values({
                id, name: `user${id}`, email: `user${id}@example.com`, emailVerified: true,
                createdAt: "2025-01-01", updatedAt: "2025-01-01",
            }).run();
            db.insert(schema.userMediaSettings).values(ALL_MEDIA_TYPES.map(type => ({
                userId: id, mediaType: type, active: true,
            }))).run();
        }
        const date = sql<string>`date('now', '+1 day')`;
        if (mediaType === MediaType.GAMES) {
            db.insert(schema.games).values({ id: 1, apiId: 1, name: "Game", imageCover: "game.jpg", releaseDate: date }).run();
            db.insert(schema.gamesList).values([1, 2].map(userId => ({ userId, mediaId: 1, status: Status.PLANNED }))).run();
        }
        else if (mediaType === MediaType.MOVIES) {
            db.insert(schema.movies).values({ id: 1, apiId: 1, name: "Movie", imageCover: "movie.jpg", duration: 90, releaseDate: date }).run();
            db.insert(schema.moviesList).values([1, 2].map(userId => ({ userId, mediaId: 1, status: Status.PLANNED }))).run();
        }
        else {
            db.insert(definition.persistence.tables.mediaTable).values({
                id: 1, apiId: 1, name: "Show", imageCover: "show.jpg", duration: 30,
                totalSeasons: 1, totalEpisodes: 10, seasonToAir: 1, episodeToAir: 1, nextEpisodeToAir: date,
            }).run();
            db.insert(definition.persistence.tables.listTable).values([1, 2].map(userId => ({
                userId, mediaId: 1, status: Status.PLANNED, currentSeason: 1, currentEpisode: 0,
            }))).run();
        }
    });

    if (mediaType === MediaType.SERIES) {
        it("creates release notifications through the notification task without duplicates", async () => {
            const taskContext: TaskContext = {
                increment: vi.fn(), metric: vi.fn(), warn: vi.fn(), info: vi.fn(), error: vi.fn(),
                step: async (_name, fn) => fn(),
            };
            await createMediaNotificationsTask.handler(taskContext, {});
            await createMediaNotificationsTask.handler(taskContext, {});
            const notifications = dbContext.db.select().from(schema.mediaNotifications).all();
            expect(notifications).toHaveLength(2);
            expect(notifications.map(notification => notification.mediaType)).toEqual([mediaType, mediaType]);
        });

        it("saves independent media-type preferences for the authenticated user", () => {
            const notifications = Object.fromEntries(ALL_MEDIA_TYPES.map(type => [type, type !== mediaType])) as Record<MediaType, boolean>;
            statsMutations.updateUserMediaListSettings(1, { [MediaType.ANIME]: false }, notifications);
            const settings = dbContext.db.select().from(schema.userMediaSettings).where(eq(schema.userMediaSettings.userId, 1)).all();
            for (const setting of settings) {
                expect(setting.releaseNotificationsEnabled).toBe(setting.mediaType !== mediaType);
                expect(setting.active).toBe(setting.mediaType !== MediaType.ANIME);
            }
            expect(reads.getUpcomingMedia(undefined, true).map(item => item.userId)).toEqual([2]);
        });
    }

    it("does not generate notifications for inactive media types", () => {
        dbContext.db.update(schema.userMediaSettings).set({ active: false }).where(eq(schema.userMediaSettings.mediaType, mediaType)).run();
        expect(reads.getUpcomingMedia(undefined, true)).toHaveLength(0);
        expect(reads.getUpcomingMedia(1)).toHaveLength(1);
    });

    it.runIf(mediaType === MediaType.GAMES || mediaType === MediaType.MOVIES)("requires a release date within the next seven days", () => {
        for (const releaseDate of [null, sql<string>`date('now', '-1 day')`, sql<string>`date('now', '+8 days')`]) {
            dbContext.db.update(mediaTable).set({ releaseDate }).run();
            expect(reads.getUpcomingMedia(undefined, true)).toHaveLength(0);
        }
        dbContext.db.update(mediaTable).set({ releaseDate: sql<string>`date('now', '+7 days')` }).run();
        expect(reads.getUpcomingMedia(undefined, true)).toHaveLength(2);
    });

    it.runIf(mediaType === MediaType.GAMES)("saves a title preference only for its owner", () => {
        const mutations = createGamesMutations(createGamesReads());
        mutations.updateUserMediaNotifications(1, 1, false);
        expect(reads.getUpcomingMedia(undefined, true).map(item => item.userId)).toEqual([2]);
        expect(() => mutations.updateUserMediaNotifications(3, 1, false)).toThrow("Media not in your list");
        mutations.updateUserMediaNotifications(1, 1, true);
        expect(reads.getUpcomingMedia(undefined, true)).toHaveLength(2);
    });

    it("defaults to enabled and combines per-type and per-title preferences without hiding calendar entries", () => {
        const { db } = dbContext;
        expect(reads.getUpcomingMedia(undefined, true)).toHaveLength(2);
        db.update(listTable).set({ releaseNotificationsEnabled: false }).where(eq(listTable.userId, 1)).run();
        expect(reads.getUpcomingMedia(undefined, true).map(item => item.userId)).toEqual([2]);
        db.update(schema.userMediaSettings).set({ releaseNotificationsEnabled: false }).where(and(
            eq(schema.userMediaSettings.userId, 2), ne(schema.userMediaSettings.mediaType, mediaType),
        )).run();
        expect(reads.getUpcomingMedia(undefined, true).map(item => item.userId)).toEqual([2]);
        db.update(schema.userMediaSettings).set({ releaseNotificationsEnabled: false }).where(and(
            eq(schema.userMediaSettings.userId, 2), eq(schema.userMediaSettings.mediaType, mediaType),
        )).run();
        expect(reads.getUpcomingMedia(undefined, true)).toHaveLength(0);
        expect(reads.getUpcomingMedia(1)).toHaveLength(1);
        const tomorrow = db.select({ date: sql<string>`date('now', '+1 day')` }).from(mediaTable).get()!.date;
        expect(reads.getReleaseCalendarMedia(1, { startDate: tomorrow, endDate: tomorrow })).toHaveLength(1);
        db.update(schema.userMediaSettings).set({ releaseNotificationsEnabled: true }).run();
        expect(reads.getUpcomingMedia(undefined, true).map(item => item.userId)).toEqual([2]);
        db.update(listTable).set({ releaseNotificationsEnabled: true }).where(eq(listTable.userId, 1)).run();
        expect(reads.getUpcomingMedia(undefined, true)).toHaveLength(2);
    });
});
