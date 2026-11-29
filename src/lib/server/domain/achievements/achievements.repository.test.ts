import Database from "bun:sqlite";
import {and, eq, sql} from "drizzle-orm";
import * as schema from "@/lib/server/database/schema";
import {createDrizzleClient, migrateDatabase} from "@/lib/server/database/sqlite";
import type {SQLiteBunDatabase} from "drizzle-orm/bun-sqlite";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {AchievementCategory, MediaType, Status, UpdateType} from "@/lib/utils/enums";
import {AchievementsRepository} from "./achievements.repository";
import {AchievementsService} from "./achievements.service";
import {formatAchievementCount, formatAchievementRemaining} from "@/lib/utils/achievements";
import {setupMediaModule} from "@/lib/server/core/container/media.module";


const dbContext = vi.hoisted(() => ({ db: undefined as unknown as SQLiteBunDatabase }));


vi.mock("@/lib/server/database/db", () => ({
    get db() { return dbContext.db; },
}));


describe("flat achievements & permanent unlocks", () => {
    let sqlite: Database;

    const progressFor = (achievementId: number, userId = 1) => dbContext.db
        .select()
        .from(schema.userAchievement)
        .where(and(
            eq(schema.userAchievement.achievementId, achievementId),
            eq(schema.userAchievement.userId, userId),
        ))
        .get();

    beforeEach(() => {
        sqlite = new Database(":memory:");
        const db = createDrizzleClient(sqlite);
        dbContext.db = db;
        migrateDatabase(db, { migrationsFolder: "./drizzle" });
        sqlite.run("PRAGMA foreign_keys = ON");

        db.insert(schema.user).values([1, 2, 3, 4].map((id) => ({
            id,
            name: `player-${id}`,
            email: `player-${id}@example.invalid`,
            emailVerified: true,
            createdAt: "2026-01-01 00:00:00",
            updatedAt: "2026-01-01 00:00:00",
        }))).run();

        db.insert(schema.userMediaSettings).values([
            // Users 1 & 2: Level 5+ in movies (timeSpent >= 600)
            { userId: 1, mediaType: MediaType.MOVIES, active: true, totalEntries: 4, timeSpent: 900 },
            { userId: 2, mediaType: MediaType.MOVIES, active: true, totalEntries: 6, timeSpent: 650 },
            // User 3: Level 5+ globally via books, but movies disabled
            { userId: 3, mediaType: MediaType.MOVIES, active: false, totalEntries: 0, timeSpent: 0 },
            { userId: 3, mediaType: MediaType.BOOKS, active: true, totalEntries: 5, timeSpent: 700 },
            // User 4: drive-by account below Level 5 (1 movie, 120 min) — excluded from rarity pools
            { userId: 4, mediaType: MediaType.MOVIES, active: true, totalEntries: 1, timeSpent: 120 },
            { userId: 1, mediaType: MediaType.BOOKS, active: true, totalEntries: 2, timeSpent: 300 },
        ]).run();

        AchievementsRepository.seedAchievements([
            {
                codeName: "movies_director_4",
                name: "Director Devotee",
                description: "Finish 4 movies by one director",
                category: AchievementCategory.MOVIES,
                mediaType: MediaType.MOVIES,
                icon: "clapperboard",
                shape: "hex",
                pattern: "rays",
                target: 4,
                sortOrder: 1,
            },
            {
                codeName: "secret_privacy_policy",
                name: "Wait, Someone Actually Read It?",
                description: "Visit privacy policy",
                category: AchievementCategory.SECRETS,
                mediaType: null,
                icon: "secret-book",
                shape: "diamond",
                pattern: "rings",
                secret: true,
                target: 1,
                sortOrder: 1,
            },
        ]);
    });

    afterEach(() => sqlite.close());

    it("tracks progress while locked, unlocks permanently with frozen metadata, and resets dropped locked rows", () => {
        const ach = AchievementsRepository.getAchievementByCodeName("movies_director_4")!;

        // Initial partial progress for user 1 and 2
        const firstPass = AchievementsRepository.upsertAchievementProgress(ach, [
            { userId: 1, value: 2, label: "Denis Villeneuve" },
            { userId: 2, value: 1, label: "Greta Gerwig" },
        ]);
        expect(firstPass).toEqual([]);
        expect(progressFor(ach.id, 1)).toMatchObject({
            count: 2,
            progress: 50,
            completed: false,
            completedAt: null,
            metadata: { label: "Denis Villeneuve" },
        });

        // User 1 crosses target -> unlocks permanently; user 2 drops to 0 -> resets
        const secondPass = AchievementsRepository.upsertAchievementProgress(ach, [
            { userId: 1, value: 4, label: "Christopher Nolan" },
        ]);
        expect(secondPass).toHaveLength(1);
        expect(secondPass[0]).toMatchObject({
            codeName: "movies_director_4",
            metadata: { label: "Christopher Nolan" },
        });
        expect(progressFor(ach.id, 1)).toMatchObject({
            count: 4,
            progress: 100,
            completed: true,
            metadata: { label: "Christopher Nolan" },
        });
        expect(progressFor(ach.id, 2)).toMatchObject({
            count: 0,
            progress: 0,
            completed: false,
            metadata: null,
        });

        // Freeze custom completedAt and verify subsequent lower/empty evaluations NEVER revoke or overwrite metadata
        const originalCompletedAt = "2026-03-01 12:00:00";
        dbContext.db.update(schema.userAchievement)
            .set({ completedAt: originalCompletedAt })
            .where(and(eq(schema.userAchievement.userId, 1), eq(schema.userAchievement.achievementId, ach.id)))
            .run();

        const thirdPass = AchievementsRepository.upsertAchievementProgress(ach, []);
        expect(thirdPass).toEqual([]);
        expect(progressFor(ach.id, 1)).toMatchObject({
            count: 4,
            progress: 100,
            completed: true,
            completedAt: originalCompletedAt,
            metadata: { label: "Christopher Nolan" },
        });
        expect(sqlite.query("PRAGMA foreign_key_check").all()).toEqual([]);
    });

    it("unlocks event achievements idempotently and computes rarity against eligible active users", () => {
        const movieAch = AchievementsRepository.getAchievementByCodeName("movies_director_4")!;
        const secretAch = AchievementsRepository.getAchievementByCodeName("secret_privacy_policy")!;

        // User 1 unlocks movie achievement (2 eligible Lvl 5+ movie users: 1 & 2; user 3 inactive, user 4 < Lvl 5 -> 50%)
        AchievementsRepository.upsertAchievementProgress(movieAch, [
            { userId: 1, value: 4, label: "Nolan" },
            { userId: 4, value: 4, label: "Nolan" },
        ]);

        // User 1 unlocks secret achievement twice -> only first call returns a toast (3 eligible Lvl 5+ users: 1, 2, 3 -> 33.33%)
        const firstUnlock = AchievementsRepository.unlockEventAchievement(1, secretAch);
        const secondUnlock = AchievementsRepository.unlockEventAchievement(1, secretAch);
        // Drive-by user 4 also unlocks secret, but should not inflate rarity pool
        AchievementsRepository.unlockEventAchievement(4, secretAch);

        expect(firstUnlock).toMatchObject({ codeName: "secret_privacy_policy", secret: true });
        expect(secondUnlock).toBeNull();

        AchievementsRepository.calculateAllAchievementsRarity();

        const refreshedMovie = AchievementsRepository.getAchievementByCodeName("movies_director_4")!;
        const refreshedSecret = AchievementsRepository.getAchievementByCodeName("secret_privacy_policy")!;

        expect(refreshedMovie.rarity).toBe(50);
        expect(refreshedSecret.rarity).toBeCloseTo(33.33, 2);

        const stats = AchievementsRepository.countUnlockedAndRareAchievements(1);
        expect(stats).toEqual({ unlocked: 2, rare: 0 });
    });

    it("requires two years of membership and 12 updates in each rolling year for MyLists Veteran", async () => {
        const mediaModule = setupMediaModule();
        const service = new AchievementsService(AchievementsRepository, mediaModule.registries.mediaAchievements);
        service.seedAllAchievements();
        const veteran = AchievementsRepository.getAchievementByCodeName("general_veteran")!;

        dbContext.db.update(schema.user).set({ createdAt: sql`datetime('now')` }).run();
        dbContext.db.update(schema.user).set({ createdAt: "2019-05-31 21:08:45.307413" })
            .where(eq(schema.user.id, 1)).run();
        dbContext.db.update(schema.user).set({ createdAt: sql`datetime('now', '-2 years')` })
            .where(eq(schema.user.id, 2)).run();
        dbContext.db.update(schema.user).set({ createdAt: sql`datetime('now', '-3 years')` })
            .where(eq(schema.user.id, 3)).run();
        dbContext.db.update(schema.user).set({ createdAt: sql`datetime('now', '-2 years', '+1 day')` })
            .where(eq(schema.user.id, 4)).run();
        dbContext.db.update(schema.userMediaSettings).set({ timeSpent: 0 }).run();
        for (const [userId, mediaType, offset, updateCount] of [
            [1, MediaType.MOVIES, "-18 months", 6],
            [1, MediaType.BOOKS, "-18 months", 6],
            [1, MediaType.MOVIES, "-6 months", 6],
            [1, MediaType.BOOKS, "-6 months", 6],
            [2, MediaType.MOVIES, "-18 months", 12],
            [2, MediaType.MOVIES, "-6 months", 12],
            [3, MediaType.BOOKS, "-18 months", 12],
            [3, MediaType.BOOKS, "-6 months", 11],
            [3, MediaType.MOVIES, "-6 months", 12], // Disabled updates do not contribute.
            [3, MediaType.BOOKS, "+1 month", 12], // Future-dated updates do not contribute.
            [4, MediaType.MOVIES, "-18 months", 12],
            [4, MediaType.MOVIES, "-6 months", 12],
        ] as const) {
            dbContext.db.insert(schema.userMediaUpdate).values(Array.from({ length: updateCount }, (_, index) => ({
                userId,
                mediaType,
                mediaId: index + 1,
                mediaName: "Veteran tracking history",
                updateType: UpdateType.RATING,
                timestamp: sql`datetime('now', ${offset})`,
            }))).run();
        }

        const unlocked = await service.evaluateUserCategories(1, [AchievementCategory.GENERAL], ["rating"]);
        expect(unlocked.map(item => item.codeName)).toContain(veteran.codeName);
        expect(progressFor(veteran.id)).toMatchObject({ completed: true, progress: 100 });

        service.calculateCategory(AchievementCategory.GENERAL);
        expect(progressFor(veteran.id, 2)?.completed).toBe(true);
        expect(progressFor(veteran.id, 3)?.completed ?? false).toBe(false);
        expect(progressFor(veteran.id, 4)?.completed ?? false).toBe(false);

        dbContext.db.insert(schema.userMediaUpdate).values({
            userId: 3, mediaType: MediaType.BOOKS, mediaId: 99, mediaName: "Twelfth update", updateType: UpdateType.PAGE,
        }).run();
        const activityUnlock = await service.evaluateUserCategories(3, [AchievementCategory.GENERAL], ["progress"]);
        expect(activityUnlock.map(item => item.codeName)).toContain(veteran.codeName);

        dbContext.db.update(schema.user).set({ createdAt: sql`datetime('now', '-3 years')` })
            .where(eq(schema.user.id, 4)).run();
        dbContext.db.update(schema.userMediaUpdate).set({ timestamp: sql`datetime('now', '-6 months')` })
            .where(eq(schema.userMediaUpdate.userId, 4)).run();
        dbContext.db.insert(schema.userMediaUpdate).values(Array.from({ length: 12 }, (_, index) => ({
            userId: 4, mediaType: MediaType.MOVIES, mediaId: index + 1, mediaName: "Older history", updateType: UpdateType.STATUS,
            timestamp: sql`datetime('now', '-3 years')`,
        }))).run();
        service.calculateCategory(AchievementCategory.GENERAL);
        expect(progressFor(veteran.id, 4)?.completed ?? false).toBe(false);
        dbContext.db.delete(schema.userMediaUpdate).where(eq(schema.userMediaUpdate.userId, 4)).run();
        service.calculateCategory(AchievementCategory.GENERAL);
        expect(progressFor(veteran.id, 4)?.completed ?? false).toBe(false);

        const earned = progressFor(veteran.id);
        dbContext.db.delete(schema.userMediaUpdate).where(eq(schema.userMediaUpdate.userId, 1)).run();
        service.seedAllAchievements();
        service.calculateCategory(AchievementCategory.GENERAL);
        expect(progressFor(veteran.id)).toEqual(earned);
    });

    it("seeds the full catalog and runs every state evaluator without SQL errors", async () => {
        const mediaModule = setupMediaModule();
        const service = new AchievementsService(AchievementsRepository, mediaModule.registries.mediaAchievements);

        const totalSeeded = service.seedAllAchievements();
        expect(totalSeeded).toBeGreaterThanOrEqual(90);

        // Add sample records to exercise live single-user unlocks + metadata
        dbContext.db.insert(schema.movies).values({
            id: 10,
            apiId: 10,
            name: "Interstellar",
            duration: 169,
            directorName: "Christopher Nolan",
            originalLanguage: "en",
            releaseDate: "2014-11-05",
            imageCover: "interstellar.jpg",
        }).run();
        dbContext.db.insert(schema.moviesList).values({
            id: 10,
            userId: 1,
            mediaId: 10,
            status: Status.COMPLETED,
            rating: 2,
            comment: "Too loud in IMAX",
        }).run();

        const unlocked = await service.evaluateUserCategories(1, [
            AchievementCategory.MOVIES,
            AchievementCategory.SECRETS,
        ]);
        const unlockedCodes = unlocked.map((item) => item.codeName);
        expect(unlockedCodes).toContain("movies_first");
        expect(unlockedCodes).toContain("secret_harsh_critic");

        // Re-running evaluation should not re-emit already unlocked achievements
        const secondEval = await service.evaluateUserCategories(1, [
            AchievementCategory.MOVIES,
            AchievementCategory.SECRETS,
        ]);
        expect(secondEval).toEqual([]);

        // Execute every single category batch evaluator + rarity recalculation
        for (const category of service.getAllCatalogCategories()) {
            service.calculateCategory(category);
        }
        service.calculateAllAchievementsRarity();

        const pageData = service.getUserAchievementsPageData(1, 2);
        expect(pageData.summary.totalUnlocked).toBeGreaterThanOrEqual(2);
        expect(pageData.items.every((item) => item.viewerProgress !== null)).toBe(true);
    });

    it("prefers positive rarity over 0% for rarest trophy/showcase, excludes disabled media from secrets, and avoids backlog false positives", async () => {
        const mediaModule = setupMediaModule();
        const service = new AchievementsService(AchievementsRepository, mediaModule.registries.mediaAchievements);
        service.seedAllAchievements();

        // Add an old movie completed on day 1 and edited 2 years later -> must NOT unlock secret_backlog_slayer
        dbContext.db.insert(schema.movies).values([
            {
                id: 20,
                apiId: 20,
                name: "Day One Movie",
                duration: 120,
                releaseDate: "2026-05-01",
                imageCover: "m20.jpg",
            },
            {
                id: 21,
                apiId: 21,
                name: "Backlog Movie",
                duration: 110,
                releaseDate: "2020-01-01",
                imageCover: "m21.jpg",
            },
        ]).run();

        dbContext.db.insert(schema.moviesList).values([
            {
                id: 20,
                userId: 1,
                mediaId: 20,
                status: Status.COMPLETED,
                rating: 10,
                favorite: true,
                redo: 3,
                comment: "Absolute cinema",
                addedAt: "2024-01-01 10:00:00",
                lastUpdated: "2026-05-02 10:00:00",
            },
            // User 3 has Movies DISABLED: must NOT unlock secret_harsh_critic
            {
                id: 21,
                userId: 3,
                mediaId: 21,
                status: Status.COMPLETED,
                rating: 1,
                comment: "Terrible",
                addedAt: "2024-01-01 10:00:00",
                lastUpdated: "2026-05-02 10:00:00",
            },
        ]).run();

        dbContext.db.insert(schema.userMediaUpdate).values({
            userId: 1,
            mediaId: 20,
            mediaName: "Day One Movie",
            mediaType: MediaType.MOVIES,
            updateType: UpdateType.STATUS,
            payload: { old_value: null, new_value: Status.COMPLETED },
            timestamp: "2026-05-02 18:00:00",
        }).run();

        const user1Unlocks = (await service.evaluateUserCategories(1, [AchievementCategory.MOVIES, AchievementCategory.SECRETS])).map((a) => a.codeName);
        expect(user1Unlocks).toContain("secret_love_letter");
        expect(user1Unlocks).toContain("secret_superfan");
        expect(user1Unlocks).toContain("secret_day_one");
        expect(user1Unlocks).not.toContain("secret_backlog_slayer");

        const user3Unlocks = (await service.evaluateUserCategories(3, [AchievementCategory.SECRETS])).map((a) => a.codeName);
        expect(user3Unlocks).not.toContain("secret_harsh_critic");

        // Now complete a title that actually transitioned from Planned -> Completed after 365+ days
        dbContext.db.insert(schema.moviesList).values({
            id: 22,
            userId: 1,
            mediaId: 21,
            status: Status.COMPLETED,
            addedAt: "2024-01-01 10:00:00",
            lastUpdated: "2026-05-02 10:00:00",
        }).run();
        dbContext.db.insert(schema.userMediaUpdate).values({
            userId: 1,
            mediaId: 21,
            mediaName: "Backlog Movie",
            mediaType: MediaType.MOVIES,
            updateType: UpdateType.STATUS,
            payload: { old_value: Status.PLANNED, new_value: Status.COMPLETED },
            timestamp: "2026-05-02 10:00:00",
        }).run();

        const backlogUnlock = await service.evaluateUserCategories(1, [AchievementCategory.SECRETS]);
        expect(backlogUnlock.map((a) => a.codeName)).toContain("secret_backlog_slayer");
        expect(backlogUnlock.find((a) => a.codeName === "secret_backlog_slayer")?.metadata).toEqual({ label: "Backlog Movie" });

        // Set one unlocked achievement to rarity 0% and another to 1.5% -> 1.5% MUST win as rarest
        dbContext.db.update(schema.achievement).set({ rarity: 0 }).where(eq(schema.achievement.codeName, "secret_superfan")).run();
        dbContext.db.update(schema.achievement).set({ rarity: 1.5 }).where(eq(schema.achievement.codeName, "secret_day_one")).run();
        dbContext.db.update(schema.achievement).set({ rarity: 25 }).where(eq(schema.achievement.codeName, "secret_love_letter")).run();

        const pageData = service.getUserAchievementsPageData(1, undefined, ["secret_day_one", "nonexistent_disabled"]);
        expect(pageData.summary.rarestUnlocked?.name).toBe("Day One Fan");
        expect(pageData.pinnedCodeNames).toEqual(["secret_day_one"]);

        const showcase = service.getProfileShowcase(1, []);
        expect(showcase.items[0]?.codeName).toBe("secret_day_one");
    });

    it("handles TV season redos accurately in superfan and sunk_cost, guards day_one against backdating, scopes triggers, and returns recent async unlocks", async () => {
        const mediaModule = setupMediaModule();
        const service = new AchievementsService(AchievementsRepository, mediaModule.registries.mediaAchievements);
        const totalSeeded = service.seedAllAchievements();
        expect(totalSeeded).toBe(141);

        // Activate series for user 1
        dbContext.db.insert(schema.userMediaSettings).values({
            userId: 1,
            mediaType: MediaType.SERIES,
            active: true,
            totalEntries: 1,
            timeSpent: 900,
        }).run();

        // 4-season series, 10 eps each (40 total). User watched S1-S2 (20 eps = 50%), rewatched S1 once and S2 once, S3 once (sum redo = 3, max season redo = 1),
        // then dropped it: total = 20 + 20 redo = 40, wait -> let's make S1 (10 eps, redo=2), S2 (10 eps, redo=1), watched=15 -> total = 15 + 30 = 45 (or total=35 < 40).
        // Specifically: 4 seasons x 10 eps = 40 total. Watched S1 (10) + 5 of S2 (15 eps = 37.5%), rewatched S1 twice (redo=2 -> 20 redo eps, total = 35 = 87.5% of 40!).
        // And add S3 redo=1 so sum redo = 3 (but max per-season redo = 2!).
        // Neither secret_superfan nor secret_sunk_cost should unlock!
        dbContext.db.insert(schema.series).values({
            id: 50,
            apiId: 50,
            name: "Four Season Drama",
            duration: 45,
            totalSeasons: 4,
            totalEpisodes: 40,
            imageCover: "s50.jpg",
        }).run();
        dbContext.db.insert(schema.seriesEpisodesPerSeason).values([
            { mediaId: 50, season: 1, episodes: 10 },
            { mediaId: 50, season: 2, episodes: 10 },
            { mediaId: 50, season: 3, episodes: 10 },
            { mediaId: 50, season: 4, episodes: 10 },
        ]).run();
        dbContext.db.insert(schema.seriesList).values({
            id: 50,
            userId: 1,
            mediaId: 50,
            status: Status.DROPPED,
            currentSeason: 2,
            currentEpisode: 5,
            redo: 3,
            total: 35,
        }).run();
        dbContext.db.insert(schema.seriesListSeasons).values([
            { listId: 50, season: 1, redo: 2 },
            { listId: 50, season: 2, redo: 0 },
            { listId: 50, season: 3, redo: 1 },
            { listId: 50, season: 4, redo: 0 },
        ]).run();

        const falsePositiveCheck = await service.evaluateUserCategories(1, [AchievementCategory.SECRETS], ["redo", "dropped"]);
        expect(falsePositiveCheck.map((a) => a.codeName)).not.toContain("secret_superfan");
        expect(falsePositiveCheck.map((a) => a.codeName)).not.toContain("secret_sunk_cost");

        // Now set season 1 redo to 3 -> secret_superfan MUST unlock via redo trigger!
        dbContext.db.update(schema.seriesListSeasons)
            .set({ redo: 3 })
            .where(and(eq(schema.seriesListSeasons.listId, 50), eq(schema.seriesListSeasons.season, 1)))
            .run();

        const superfanUnlock = await service.evaluateEvent(1, { type: "media-updated", mediaType: MediaType.SERIES, updateType: UpdateType.REDO, status: Status.DROPPED });
        expect(superfanUnlock.map((a) => a.codeName)).toContain("secret_superfan");

        // Now raise first-watch progress to 32/40 (80%, with 30 redo eps -> total = 62? No, redo=3*10 + 1*10 = 40 -> total = 72, first-watch = 32 -> 80% < 40)
        dbContext.db.update(schema.seriesList)
            .set({ currentSeason: 4, currentEpisode: 2, total: 72 })
            .where(eq(schema.seriesList.id, 50))
            .run();

        const sunkCostUnlock = await service.evaluateEvent(1, { type: "media-updated", mediaType: MediaType.SERIES, updateType: UpdateType.STATUS, status: Status.DROPPED });
        expect(sunkCostUnlock.map((a) => a.codeName)).toContain("secret_sunk_cost");

        // Backdated old movie completion must NOT unlock secret_day_one
        dbContext.db.insert(schema.movies).values({
            id: 60,
            apiId: 60,
            name: "Classic 1999 Film",
            duration: 120,
            releaseDate: "1999-03-31",
            imageCover: "m60.jpg",
        }).run();
        dbContext.db.insert(schema.moviesList).values({
            id: 60,
            userId: 1,
            mediaId: 60,
            status: Status.COMPLETED,
            addedAt: "2026-11-28 10:00:00",
        }).run();
        dbContext.db.insert(schema.userMediaUpdate).values({
            userId: 1,
            mediaId: 60,
            mediaName: "Classic 1999 Film",
            mediaType: MediaType.MOVIES,
            updateType: UpdateType.STATUS,
            payload: { old_value: null, new_value: Status.COMPLETED },
            timestamp: "1999-03-31 12:00:00",
        }).run();

        const backdatedCheck = await service.evaluateEvent(1, { type: "media-updated", mediaType: MediaType.MOVIES, updateType: UpdateType.STATUS, status: Status.COMPLETED });
        expect(backdatedCheck.map((a) => a.codeName)).not.toContain("secret_day_one");

        // Async recent unlock sync returns only unlocks after watermark and excludes empty initial call
        const initialWatermark = service.getRecentUnlockedAchievements(1);
        expect(initialWatermark.items).toEqual([]);
        expect(initialWatermark.seenCodes).toEqual([]);
        expect(initialWatermark.serverNow).toBeTruthy();

        const recentSinceOld = service.getRecentUnlockedAchievements(1, "2020-01-01 00:00:00");
        expect(recentSinceOld.totalNew).toBeGreaterThanOrEqual(2);
        expect(recentSinceOld.items.length).toBeLessThanOrEqual(3);
        expect(recentSinceOld.seenCodes).toHaveLength(recentSinceOld.totalNew);
    });

    it("evaluates new medium-specific, minigame, and secret SQL achievements accurately", async () => {
        const mediaModule = setupMediaModule();
        const service = new AchievementsService(AchievementsRepository, mediaModule.registries.mediaAchievements);
        service.seedAllAchievements();

        // Activate games for user 1
        dbContext.db.insert(schema.userMediaSettings).values({
            userId: 1,
            mediaType: MediaType.GAMES,
            active: true,
            totalEntries: 2,
            timeSpent: 3000,
        }).run();

        // 3 horror movies completed on the same October day, one previously dropped + custom cover, all in same franchise
        dbContext.db.insert(schema.movies).values([
            { id: 101, apiId: 101, name: "Scream", duration: 111, collectionId: 900, releaseDate: "1996-12-20", imageCover: "m101.jpg" },
            { id: 102, apiId: 102, name: "Scream 2", duration: 120, collectionId: 900, releaseDate: "1997-12-12", imageCover: "m102.jpg" },
            { id: 103, apiId: 103, name: "Scream 3", duration: 116, collectionId: 900, releaseDate: "2000-02-04", imageCover: "m103.jpg" },
        ]).run();
        dbContext.db.insert(schema.moviesGenre).values({ mediaId: 101, name: "Horror" }).run();
        dbContext.db.insert(schema.moviesList).values([
            { id: 101, userId: 1, mediaId: 101, status: Status.COMPLETED, customCover: "custom-scream.jpg" },
            { id: 102, userId: 1, mediaId: 102, status: Status.COMPLETED },
            { id: 103, userId: 1, mediaId: 103, status: Status.COMPLETED },
        ]).run();
        dbContext.db.insert(schema.userMediaUpdate).values([
            { userId: 1, mediaId: 101, mediaName: "Scream", mediaType: MediaType.MOVIES, updateType: UpdateType.STATUS, payload: { old_value: Status.DROPPED, new_value: Status.COMPLETED }, timestamp: "2026-10-31 18:00:00" },
            { userId: 1, mediaId: 102, mediaName: "Scream 2", mediaType: MediaType.MOVIES, updateType: UpdateType.STATUS, payload: { old_value: Status.PLANNED, new_value: Status.COMPLETED }, timestamp: "2026-10-31 20:00:00" },
            { userId: 1, mediaId: 103, mediaName: "Scream 3", mediaType: MediaType.MOVIES, updateType: UpdateType.STATUS, payload: { old_value: Status.PLANNED, new_value: Status.COMPLETED }, timestamp: "2026-10-31 22:00:00" },
        ]).run();

        // Speedrunner (4h on 10h HLTB = 40%) + Scenic Route (30h on 10h HLTB = 300%)
        dbContext.db.insert(schema.games).values([
            { id: 201, apiId: 201, name: "Fast Game", hltbMainTime: 10, imageCover: "g201.jpg" },
            { id: 202, apiId: 202, name: "Slow Game", hltbMainTime: 10, imageCover: "g202.jpg" },
        ]).run();
        dbContext.db.insert(schema.gamesList).values([
            { id: 201, userId: 1, mediaId: 201, status: Status.COMPLETED, playtime: 240 },
            { id: 202, userId: 1, mediaId: 202, status: Status.COMPLETED, playtime: 1800 },
        ]).run();

        // WCF run with 4 media types, score 10, and a <180-day photo finish round
        dbContext.db.insert(schema.whichCameFirstRuns).values({
            id: 301,
            userId: 1,
            score: 10,
            status: "lost",
            selectedMediaTypes: [MediaType.MOVIES, MediaType.SERIES, MediaType.GAMES, MediaType.ANIME],
        }).run();
        dbContext.db.insert(schema.whichCameFirstRounds).values({
            id: 301,
            runId: 301,
            roundNumber: 1,
            leftMediaId: 101,
            leftMediaType: MediaType.MOVIES,
            leftReleaseDate: "2020-01-01",
            rightMediaId: 102,
            rightMediaType: MediaType.MOVIES,
            rightReleaseDate: "2020-04-01",
            correct: true,
            selectedSide: "left",
            answeredAt: "2026-10-31 12:00:00",
        }).run();

        // Moviedle buzzer beater (5th guess on 5-level daily puzzle)
        dbContext.db.insert(schema.dailyMediadle).values({
            id: 401,
            mediaType: MediaType.MOVIES,
            mediaId: 101,
            date: "2026-10-31",
            pixelationLevels: 5,
        }).run();
        dbContext.db.insert(schema.userMediadleProgress).values({
            id: 401,
            userId: 1,
            dailyMediadleId: 401,
            attempts: 5,
            completed: true,
            succeeded: true,
            completionTime: "2026-10-31 12:05:00",
        }).run();

        const unlockedCodes = (await service.evaluateUserAll(1)).map((a) => a.codeName);
        expect(unlockedCodes).toEqual(expect.arrayContaining([
            "secret_change_of_heart",
            "secret_spooky_season",
            "secret_triple_feature",
            "secret_custom_touch",
            "secret_speedrunner",
            "secret_scenic_route",
            "secret_moviedle_buzzer",
            "minigames_wcf_photo_finish",
            "minigames_wcf_mixed_10",
        ]));

        // Franchise progress should be 1/3 (not unlocked yet)
        const franchiseAch = AchievementsRepository.getAchievementByCodeName("movies_franchises_3")!;
        expect(progressFor(franchiseAch.id, 1)).toMatchObject({ count: 1, completed: false });

        // Monotonic single-item check must never regress locked actor progress or count malformed release dates as classic
        dbContext.db.insert(schema.moviesActors).values([
            { mediaId: 101, name: "Lead Actor" },
            { mediaId: 102, name: "Lead Actor" },
            { mediaId: 103, name: "Lead Actor" },
        ]).run();
        await service.evaluateEvent(1, { type: "media-updated", mediaType: MediaType.MOVIES, updateType: UpdateType.STATUS, status: Status.COMPLETED, mediaId: 103 });
        const actorAch = AchievementsRepository.getAchievementByCodeName("movies_actor_12")!;
        expect(progressFor(actorAch.id, 1)).toMatchObject({ count: 3, completed: false, metadata: { label: "Lead Actor" } });

        // Completing a movie with a different actor (count=1) and malformed release_date must keep count=3 and classic=0
        dbContext.db.insert(schema.movies).values({
            id: 104,
            apiId: 104,
            name: "Bad Date Film",
            duration: 100,
            releaseDate: "0000-00-00",
            imageCover: "m104.jpg",
        }).run();
        dbContext.db.insert(schema.moviesActors).values({ mediaId: 104, name: "One-Off Actor" }).run();
        dbContext.db.insert(schema.moviesList).values({ id: 104, userId: 1, mediaId: 104, status: Status.COMPLETED }).run();
        await service.evaluateEvent(1, { type: "media-updated", mediaType: MediaType.MOVIES, updateType: UpdateType.STATUS, status: Status.COMPLETED, mediaId: 104 });

        expect(progressFor(actorAch.id, 1)).toMatchObject({ count: 3, completed: false, metadata: { label: "Lead Actor" } });
        const classicAch = AchievementsRepository.getAchievementByCodeName("movies_classic_10")!;
        expect(progressFor(classicAch.id, 1)).toBeUndefined();
    });

    it("enforces self-like exclusion, backdated triple feature, book classic guard, game perfect label stripping, disabled-media isolation, and recent unlock exclusions", async () => {
        const mediaModule = setupMediaModule();
        const service = new AchievementsService(AchievementsRepository, mediaModule.registries.mediaAchievements);
        service.seedAllAchievements();

        // 1. Self-likes must not count toward community_collection_liked (even if likeCount is incremented)
        dbContext.db.insert(schema.collections).values({
            id: 1,
            ownerId: 1,
            title: "My List",
            likeCount: 1,
        }).run();
        dbContext.db.insert(schema.collectionLikes).values({
            id: 1,
            collectionId: 1,
            userId: 1,
        }).run();
        await service.evaluateTriggers(1, "collection-like-received");
        const likedAch = AchievementsRepository.getAchievementByCodeName("community_collection_liked")!;
        expect(progressFor(likedAch.id, 1)).toBeUndefined();

        dbContext.db.insert(schema.collectionLikes).values({
            id: 2,
            collectionId: 1,
            userId: 2,
        }).run();
        await service.evaluateTriggers(1, "collection-like-received");
        expect(progressFor(likedAch.id, 1)).toMatchObject({ count: 1, completed: false });

        // 2. Backdated Triple Feature honors scope.loggedAt when scoped to a single movie update
        dbContext.db.insert(schema.movies).values([
            { id: 501, apiId: 501, name: "Backdated 1", duration: 100, imageCover: "m501.jpg" },
            { id: 502, apiId: 502, name: "Backdated 2", duration: 100, imageCover: "m502.jpg" },
            { id: 503, apiId: 503, name: "Backdated 3", duration: 100, imageCover: "m503.jpg" },
        ]).run();
        dbContext.db.insert(schema.moviesList).values([
            { id: 501, userId: 1, mediaId: 501, status: Status.COMPLETED },
            { id: 502, userId: 1, mediaId: 502, status: Status.COMPLETED },
            { id: 503, userId: 1, mediaId: 503, status: Status.COMPLETED },
        ]).run();
        dbContext.db.insert(schema.userMediaUpdate).values([
            { userId: 1, mediaId: 501, mediaName: "Backdated 1", mediaType: MediaType.MOVIES, updateType: UpdateType.STATUS, payload: { old_value: null, new_value: Status.COMPLETED }, timestamp: "2024-06-15 12:00:00" },
            { userId: 1, mediaId: 502, mediaName: "Backdated 2", mediaType: MediaType.MOVIES, updateType: UpdateType.STATUS, payload: { old_value: null, new_value: Status.COMPLETED }, timestamp: "2024-06-15 12:00:00" },
            { userId: 1, mediaId: 503, mediaName: "Backdated 3", mediaType: MediaType.MOVIES, updateType: UpdateType.STATUS, payload: { old_value: null, new_value: Status.COMPLETED }, timestamp: "2024-06-15 12:00:00" },
        ]).run();
        const backdatedTriple = await service.evaluateEvent(1, {
            type: "media-updated",
            mediaType: MediaType.MOVIES,
            updateType: UpdateType.STATUS,
            status: Status.COMPLETED,
            mediaId: 503,
            loggedAt: "2024-06-15",
            statusChanged: true,
        });
        expect(backdatedTriple.map((a) => a.codeName)).toContain("secret_triple_feature");

        // 3. Books with "0000-00-00" release date must NOT count as classics, and blank custom_title falls back to book name
        dbContext.db.insert(schema.books).values({
            id: 601,
            apiId: "b601",
            name: "Unknown Year Book",
            pages: 250,
            releaseDate: "0000-00-00",
            imageCover: "b601.jpg",
        }).run();
        dbContext.db.insert(schema.booksList).values({
            id: 601,
            userId: 1,
            mediaId: 601,
            status: Status.COMPLETED,
            customTitle: "   ",
            customPages: 250,
            rating: 1,
            comment: "Nope",
        }).run();
        const bookUnlocks = await service.evaluateUserCategories(1, [AchievementCategory.BOOKS, AchievementCategory.SECRETS]);
        const bookClassicAch = AchievementsRepository.getAchievementByCodeName("books_classic_5")!;
        expect(progressFor(bookClassicAch.id, 1)).toBeUndefined();
        expect(bookUnlocks.find((a) => a.codeName === "secret_harsh_critic")?.metadata).toEqual({ label: "Unknown Year Book" });

        // 4. games_perfect_1 keeps the game label while games_perfect_10 strips it
        dbContext.db.insert(schema.userMediaSettings).values({
            userId: 1,
            mediaType: MediaType.GAMES,
            active: true,
            totalEntries: 1,
            timeSpent: 600,
        }).run();
        dbContext.db.insert(schema.games).values({
            id: 701,
            apiId: 701,
            name: "Hades",
            imageCover: "g701.jpg",
        }).run();
        dbContext.db.insert(schema.gamesList).values({
            id: 701,
            userId: 1,
            mediaId: 701,
            status: Status.COMPLETED,
            achievementsUnlocked: 49,
            achievementsTotal: 49,
        }).run();
        await service.evaluateUserCategories(1, [AchievementCategory.GAMES], ["game-achievements"]);
        const perfect1 = AchievementsRepository.getAchievementByCodeName("games_perfect_1")!;
        const perfect10 = AchievementsRepository.getAchievementByCodeName("games_perfect_10")!;
        expect(progressFor(perfect1.id, 1)).toMatchObject({ completed: true, metadata: { label: "Hades" } });
        expect(progressFor(perfect10.id, 1)).toMatchObject({ count: 1, completed: false, metadata: null });

        // 5. Batch calculateCategory and evaluateUserAll skip disabled media types (user 3 has Movies disabled)
        dbContext.db.insert(schema.moviesList).values({
            id: 504,
            userId: 3,
            mediaId: 501,
            status: Status.COMPLETED,
        }).run();
        service.calculateCategory(AchievementCategory.MOVIES);
        const moviesFirst = AchievementsRepository.getAchievementByCodeName("movies_first")!;
        expect(progressFor(moviesFirst.id, 3)).toBeUndefined();
        expect((await service.evaluateUserAll(3)).map((a) => a.codeName)).not.toContain("movies_first");

        // 6. getRecentUnlockedAchievements filters excludeCodes BEFORE computing totalNew and slicing, and returns all seenCodes
        const allRecent = service.getRecentUnlockedAchievements(1, "2020-01-01 00:00:00", 3);
        expect(allRecent.totalNew).toBeGreaterThanOrEqual(3);
        expect(allRecent.seenCodes).toHaveLength(allRecent.totalNew);
        const excludedCode = allRecent.items[0]!.codeName;
        const filteredRecent = service.getRecentUnlockedAchievements(1, "2020-01-01 00:00:00", 3, [excludedCode]);
        expect(filteredRecent.totalNew).toBe(allRecent.totalNew - 1);
        expect(filteredRecent.items.map((item) => item.codeName)).not.toContain(excludedCode);
        expect(filteredRecent.seenCodes).not.toContain(excludedCode);
    });

    it("excludes Status.RANDOM from series networks, deduplicates game developers, handles boundary release years, triggers sunk_cost on progress, and matches same-second recent unlocks", async () => {
        const mediaModule = setupMediaModule();
        const service = new AchievementsService(AchievementsRepository, mediaModule.registries.mediaAchievements);
        service.seedAllAchievements();

        dbContext.db.insert(schema.userMediaSettings).values([
            { userId: 1, mediaType: MediaType.SERIES, active: true, totalEntries: 1, timeSpent: 600 },
            { userId: 1, mediaType: MediaType.GAMES, active: true, totalEntries: 1, timeSpent: 600 },
        ]).run();

        // 1. Status.RANDOM must not count toward series_networks_20 or evaluate triggers
        dbContext.db.insert(schema.series).values({
            id: 801, apiId: 801, name: "Random Show", duration: 45, totalSeasons: 1, totalEpisodes: 10, imageCover: "s801.jpg",
        }).run();
        dbContext.db.insert(schema.seriesNetwork).values({ mediaId: 801, name: "HBO" }).run();
        dbContext.db.insert(schema.seriesList).values({
            id: 801, userId: 1, mediaId: 801, status: Status.RANDOM, currentSeason: 1, currentEpisode: 0, total: 0,
        }).run();
        expect(await service.evaluateEvent(1, { type: "media-updated", mediaType: MediaType.SERIES, updateType: UpdateType.STATUS, status: Status.RANDOM, mediaId: 801 })).toEqual([]);
        await service.evaluateUserCategories(1, [AchievementCategory.SERIES]);
        const networksAch = AchievementsRepository.getAchievementByCodeName("series_networks_20")!;
        expect(progressFor(networksAch.id, 1)).toBeUndefined();

        // 2. Duplicate games_companies rows for the same developer must count as 1 game (both scoped and unscoped)
        dbContext.db.insert(schema.games).values({
            id: 802, apiId: 802, name: "Elden Ring", releaseDate: "2005", imageCover: "g802.jpg",
        }).run();
        dbContext.db.insert(schema.gamesCompanies).values([
            { mediaId: 802, name: "FromSoftware", developer: true, publisher: false },
            { mediaId: 802, name: "FromSoftware", developer: true, publisher: true },
        ]).run();
        dbContext.db.insert(schema.gamesList).values({
            id: 802, userId: 1, mediaId: 802, status: Status.COMPLETED, playtime: 1200,
        }).run();
        await service.evaluateEvent(1, { type: "media-updated", mediaType: MediaType.GAMES, updateType: UpdateType.STATUS, status: Status.COMPLETED, mediaId: 802 });
        const devAch = AchievementsRepository.getAchievementByCodeName("games_developer_5")!;
        const retroGameAch = AchievementsRepository.getAchievementByCodeName("games_retro_5")!;
        expect(progressFor(devAch.id, 1)).toMatchObject({ count: 1, metadata: { label: "FromSoftware" } });
        // Boundary year "2005" must NOT be counted as < 2005
        expect(progressFor(retroGameAch.id, 1)).toBeUndefined();

        await service.evaluateUserCategories(1, [AchievementCategory.GAMES]);
        expect(progressFor(devAch.id, 1)).toMatchObject({ count: 1, metadata: { label: "FromSoftware" } });

        // 3. Boundary year-only movie release dates ("1975" excluded, "1974" included)
        dbContext.db.insert(schema.movies).values([
            { id: 803, apiId: 803, name: "Jaws", duration: 124, releaseDate: "1975", imageCover: "m803.jpg" },
            { id: 804, apiId: 804, name: "Chinatown", duration: 130, releaseDate: "1974", imageCover: "m804.jpg" },
        ]).run();
        dbContext.db.insert(schema.moviesList).values([
            { id: 803, userId: 1, mediaId: 803, status: Status.COMPLETED },
            { id: 804, userId: 1, mediaId: 804, status: Status.COMPLETED },
        ]).run();
        await service.evaluateUserCategories(1, [AchievementCategory.MOVIES]);
        const classicMovieAch = AchievementsRepository.getAchievementByCodeName("movies_classic_10")!;
        expect(progressFor(classicMovieAch.id, 1)).toMatchObject({ count: 1, completed: false });

        // 4. secret_sunk_cost unlocks when progress is raised on an already-dropped series
        dbContext.db.update(schema.seriesList)
            .set({ status: Status.DROPPED, currentEpisode: 8, total: 8 })
            .where(eq(schema.seriesList.id, 801))
            .run();
        const sunkUnlock = await service.evaluateEvent(1, { type: "media-updated", mediaType: MediaType.SERIES, updateType: UpdateType.TV, status: Status.DROPPED, mediaId: 801 });
        expect(sunkUnlock.map((a) => a.codeName)).toContain("secret_sunk_cost");

        // 5. Same-second recent unlocks are included via >= and deduplicated by excludeCodes
        const exactTs = "2026-11-28 15:00:00";
        const sunkAch = AchievementsRepository.getAchievementByCodeName("secret_sunk_cost")!;
        dbContext.db.update(schema.userAchievement)
            .set({ completedAt: exactTs })
            .where(and(eq(schema.userAchievement.userId, 1), eq(schema.userAchievement.achievementId, sunkAch.id)))
            .run();
        const sameSecond = service.getRecentUnlockedAchievements(1, exactTs, 10);
        expect(sameSecond.items.map((item) => item.codeName)).toContain("secret_sunk_cost");
        const sameSecondExcluded = service.getRecentUnlockedAchievements(1, exactTs, 10, ["secret_sunk_cost"]);
        expect(sameSecondExcluded.items.map((item) => item.codeName)).not.toContain("secret_sunk_cost");

        // 6. unlockEventAchievement distinguishes recorded vs missing achievement and isolates cache invalidation errors
        const failingCache = { del: vi.fn().mockRejectedValue(new Error("Redis unavailable")) } as any;
        const serviceWithFailingCache = new AchievementsService(AchievementsRepository, mediaModule.registries.mediaAchievements, failingCache);
        expect(await serviceWithFailingCache.unlockEventAchievement(1, "nonexistent_code")).toEqual({ unlocked: null, recorded: false });
        const firstEvent = await serviceWithFailingCache.unlockEventAchievement(1, "secret_konami_code");
        expect(firstEvent.recorded).toBe(true);
        expect(firstEvent.unlocked?.codeName).toBe("secret_konami_code");
        expect(failingCache.del).toHaveBeenCalledOnce();
        expect(await serviceWithFailingCache.unlockEventAchievement(1, "secret_konami_code")).toEqual({ unlocked: null, recorded: true });

        // 7. games_long_5 counts 100h+ ON_HOLD games consistently with other active-play game achievements
        dbContext.db.insert(schema.games).values({
            id: 805, apiId: 805, name: "Persona 5", imageCover: "g805.jpg",
        }).run();
        dbContext.db.insert(schema.gamesList).values({
            id: 805, userId: 1, mediaId: 805, status: Status.ON_HOLD, playtime: 6600,
        }).run();
        await service.evaluateEvent(1, { type: "media-updated", mediaType: MediaType.GAMES, updateType: UpdateType.STATUS, status: Status.ON_HOLD, mediaId: 805 });
        const longGamesAch = AchievementsRepository.getAchievementByCodeName("games_long_5")!;
        expect(progressFor(longGamesAch.id, 1)).toMatchObject({ count: 1, completed: false });

        // 8. formatAchievementCount & formatAchievementRemaining handle fractional hours consistently
        expect(formatAchievementCount(1234.56, true)).toBe("1\u202f234.5");
        expect(formatAchievementCount(499.05, true)).toBe("499");
        expect(formatAchievementCount(999.99, false)).toBe("1\u202f000");
        expect(formatAchievementRemaining("games_hours_500", 1.4)).toBe("1.4 hours");
        expect(formatAchievementRemaining("games_hours_500", 0.1)).toBe("0.1 hours");
        expect(formatAchievementRemaining("games_hours_500", 1)).toBe("1 hour");

        // 9. Raising target refreshes locked progress even when count is unchanged, and Compare masks viewer-disabled media
        dbContext.db.update(schema.achievement)
            .set({ target: 20 })
            .where(eq(schema.achievement.id, classicMovieAch.id))
            .run();
        service.calculateCategory(AchievementCategory.MOVIES);
        expect(progressFor(classicMovieAch.id, 1)).toMatchObject({ count: 1, progress: 5, completed: false });

        // User 3 has Movies disabled; seed a historical completed movie achievement for User 3 and verify Compare hides it
        const moviesFirst = AchievementsRepository.getAchievementByCodeName("movies_first")!;
        dbContext.db.insert(schema.userAchievement).values({
            userId: 3,
            achievementId: moviesFirst.id,
            count: 1,
            progress: 100,
            completed: true,
            completedAt: "2026-01-01 00:00:00",
        }).run();
        const compared = service.getUserAchievementsPageData(1, 3);
        const comparedMoviesFirst = compared.items.find((item) => item.codeName === "movies_first");
        expect(comparedMoviesFirst?.viewerProgress).toEqual({ completed: false, count: 0, progress: 0, completedAt: null });
    });
});
