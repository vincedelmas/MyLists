import Database from "bun:sqlite";
import {and, eq} from "drizzle-orm";
import {achievement, anime, animeList, user, userAchievement, userMediaMonthlyActivity, userMediaSettings, userMediaUpdate} from "@/lib/server/database/schema";
import {createDrizzleClient, migrateDatabase} from "@/lib/server/database/sqlite";
import type {SQLiteBunDatabase} from "drizzle-orm/bun-sqlite";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {AchievementCategory, MediaType, Status, UpdateType} from "@/lib/utils/enums";
import {toActor} from "@/lib/server/authorization";


const dbContext = vi.hoisted(() => ({ db: undefined as any }));


vi.mock("@/lib/server/database/async-storage", () => ({
    getDbClient: () => dbContext.db,
}));


const { createTvRepository } = await import("@/lib/server/domain/media/tv/tv.repository");
const { createTvService } = await import("@/lib/server/domain/media/tv/tv.service");
const { StatsRepository } = await import("@/lib/server/domain/stats/stats.repository");
const { UpdateHistoryRepository } = await import("@/lib/server/domain/tracking/update-history.repository");
const { TasteSimilarityRepository } = await import("@/lib/server/domain/social/taste-similarity.repository");
const { MonthlyActivityRepository } = await import("@/lib/server/domain/tracking/monthly-activity.repository");
const { animeServerDefinition } = await import("@/lib/media-definitions/tv/anime/anime.definition.server");
const { AchievementsRepository } = await import("@/lib/server/domain/achievements/achievements.repository");


describe("disabled media visibility", () => {
    let sqlite: Database;
    let db: SQLiteBunDatabase;

    beforeEach(async () => {
        sqlite = new Database(":memory:");
        db = createDrizzleClient(sqlite);
        dbContext.db = db;

        migrateDatabase(db, { migrationsFolder: "./drizzle" });
        sqlite.run("PRAGMA foreign_keys = ON");

        await seedUserData(db);
    });

    afterEach(() => {
        sqlite.close();
        dbContext.db = undefined;
    });

    it("hides disabled media everywhere without deleting it", async () => {
        const animeService = createTvService(createTvRepository(animeServerDefinition), animeServerDefinition);

        const disabledStats = await StatsRepository.getPreComputedStatsSummary({ userId: 42 });
        const disabledUpdates = await UpdateHistoryRepository.getUserUpdates(42, 10);
        const disabledHistory = await UpdateHistoryRepository.getUserUpdatesPaginated({}, 42);
        const disabledActivity = await MonthlyActivityRepository.getPaginatedMonthlyActivities(42, {
            page: 1,
            perPage: 48,
            startMonth: "2026-04",
            endMonth: "2026-04",
        });
        const disabledAchievementPage = AchievementsRepository.getUserAchievements(42);
        const disabledUnlockedCodes = AchievementsRepository.getUserUnlockedCodeNames(42);
        const disabledCommunity = await animeService.getMediaCommunityActivity(toActor(), 100, {});
        const disabledTasteAggregates = await TasteSimilarityRepository.findCandidateAggregates(43, [MediaType.ANIME]);
        const disabledSharedFavorites = await TasteSimilarityRepository.getSharedFavMedia(43, [42], [MediaType.ANIME]);
        const [disabledCandidate] = await TasteSimilarityRepository.getCandidateProfiles([42], 43);

        expect(disabledStats.preComputedStats.totalHours).toBe(8);
        expect(disabledStats.mediaTimeDistribution.map((item) => item.name)).toEqual([MediaType.MOVIES]);
        expect(disabledUpdates.map((item) => item.mediaType)).toEqual([MediaType.MOVIES]);
        expect(disabledHistory.items.map((item) => item.mediaType)).toEqual([MediaType.MOVIES]);
        expect(disabledActivity.items.map((item) => item.mediaType)).toEqual([MediaType.MOVIES]);
        expect(disabledAchievementPage.filter((item) => item.completed).map((item) => item.name)).toEqual(["Movie achievement"]);
        expect([...disabledUnlockedCodes.active]).toEqual(["movie-ach"]);
        expect([...new Set(disabledAchievementPage.map((item) => item.mediaType))]).toEqual([MediaType.MOVIES]);
        expect(disabledCommunity.items.map(({ id }) => id)).toEqual([43]);
        expect(disabledTasteAggregates).toEqual([]);
        expect(disabledSharedFavorites).toEqual([]);
        expect(disabledCandidate.totalRatings).toBe(3);

        await db
            .update(userMediaSettings)
            .set({ active: true })
            .where(and(
                eq(userMediaSettings.userId, 42),
                eq(userMediaSettings.mediaType, MediaType.ANIME),
            ));

        const enabledStats = await StatsRepository.getPreComputedStatsSummary({ userId: 42 });
        const enabledUpdates = await UpdateHistoryRepository.getUserUpdates(42, 10);
        const enabledActivity = await MonthlyActivityRepository.getPaginatedMonthlyActivities(42, {
            page: 1,
            perPage: 48,
            startMonth: "2026-04",
            endMonth: "2026-04",
        });
        const enabledAchievements = AchievementsRepository.getUserAchievements(42).filter((item) => item.completed);
        const enabledUnlockedCodes = AchievementsRepository.getUserUnlockedCodeNames(42);
        const enabledCommunity = await animeService.getMediaCommunityActivity(toActor(), 100, {});
        const enabledTasteAggregates = await TasteSimilarityRepository.findCandidateAggregates(43, [MediaType.ANIME]);
        const enabledSharedFavorites = await TasteSimilarityRepository.getSharedFavMedia(43, [42], [MediaType.ANIME]);
        const [enabledCandidate] = await TasteSimilarityRepository.getCandidateProfiles([42], 43);

        expect(enabledStats.preComputedStats.totalHours).toBeCloseTo(1706 / 60);
        expect(enabledStats.mediaTimeDistribution.map((item) => item.name).sort()).toEqual([MediaType.ANIME, MediaType.MOVIES]);
        expect(enabledUpdates.map((item) => item.mediaType)).toEqual([MediaType.ANIME, MediaType.MOVIES]);
        expect(enabledActivity.items).toHaveLength(2);
        expect(enabledAchievements.map((item) => item.name).sort()).toEqual(["Anime achievement", "Movie achievement"]);
        expect([...enabledUnlockedCodes.active].sort()).toEqual(["anime-ach", "movie-ach"]);
        expect(enabledCommunity.items.map(({ id }) => id).sort()).toEqual([42, 43]);
        expect(enabledTasteAggregates).toMatchObject([{
            count: 1,
            candidateId: 42,
            mediaType: MediaType.ANIME,
        }]);
        expect(enabledSharedFavorites).toMatchObject([{
            name: "Hidden anime",
            mediaId: 100,
            candidateId: 42,
            mediaType: MediaType.ANIME,
        }]);
        expect(enabledCandidate.totalRatings).toBe(15);
    });

    it("keeps every profile in the Hall of Fame while redacting inactive media time", async () => {
        await db
            .update(user)
            .set({ privacy: "private" })
            .where(eq(user.id, 42));

        const hallOfFame = await StatsRepository.userHallOfFameData({});
        const privateUser = hallOfFame.rankedUsers.find(({ id }) => id === 42);
        const settings = hallOfFame.userSettingsMap.get(42);

        expect(privateUser).toBeDefined();
        expect(privateUser?.privacy).toBe("private");
        expect(settings).toEqual(expect.arrayContaining([
            expect.objectContaining({ mediaType: MediaType.MOVIES, active: true, timeSpent: 480 }),
            expect.objectContaining({ mediaType: MediaType.ANIME, active: false, timeSpent: 0 }),
        ]));
    });

});


async function seedUserData(db: SQLiteBunDatabase) {
    await db.insert(user).values({
        id: 42,
        emailVerified: true,
        name: "visibility-user",
        privacy: "public",
        email: "visibility@example.com",
        updatedAt: "2026-01-01 00:00:00",
        createdAt: "2026-01-01 00:00:00",
    });
    await db.insert(user).values({
        id: 43,
        emailVerified: true,
        name: "taste-viewer",
        privacy: "public",
        email: "taste-viewer@example.com",
        updatedAt: "2026-01-01 00:00:00",
        createdAt: "2026-01-01 00:00:00",
    });

    await db.insert(userMediaSettings).values([
        { userId: 42, mediaType: MediaType.MOVIES, active: true, timeSpent: 480, entriesRated: 3 },
        { userId: 42, mediaType: MediaType.ANIME, active: false, timeSpent: 1226, entriesRated: 12 },
        { userId: 43, mediaType: MediaType.ANIME, active: true, entriesRated: 1 },
    ]);

    await db.insert(userMediaUpdate).values([
        {
            id: 1,
            userId: 42,
            mediaId: 10,
            mediaName: "Visible movie",
            mediaType: MediaType.MOVIES,
            updateType: UpdateType.STATUS,
            timestamp: "2026-04-01 00:00:00",
        },
        {
            id: 2,
            userId: 42,
            mediaId: 100,
            mediaName: "Hidden anime",
            mediaType: MediaType.ANIME,
            updateType: UpdateType.STATUS,
            timestamp: "2026-04-02 00:00:00",
        },
    ]);

    await db.insert(userMediaMonthlyActivity).values([
        { id: 1, userId: 42, mediaId: 10, mediaType: MediaType.MOVIES, monthBucket: "2026-04", progressGained: 1 },
        { id: 2, userId: 42, mediaId: 100, mediaType: MediaType.ANIME, monthBucket: "2026-04", progressGained: 1 },
    ]);

    await db.insert(achievement).values([
        {
            id: 1,
            codeName: "movie-ach",
            name: "Movie achievement",
            description: "Movie",
            category: AchievementCategory.MOVIES,
            mediaType: MediaType.MOVIES,
            icon: "film-projector",
            shape: "circle",
            pattern: "rings",
            target: 1,
            sortOrder: 1,
        },
        {
            id: 2,
            codeName: "anime-ach",
            name: "Anime achievement",
            description: "Anime",
            category: AchievementCategory.ANIME,
            mediaType: MediaType.ANIME,
            icon: "ninja",
            shape: "circle",
            pattern: "rings",
            target: 1,
            sortOrder: 1,
        },
    ]);
    await db.insert(userAchievement).values([
        { id: 1, userId: 42, achievementId: 1, count: 1, progress: 100, completed: true, completedAt: "2026-04-01 00:00:00" },
        { id: 2, userId: 42, achievementId: 2, count: 1, progress: 100, completed: true, completedAt: "2026-04-02 00:00:00" },
    ]);

    await db.insert(anime).values({
        id: 100,
        apiId: 100,
        duration: 24,
        totalSeasons: 1,
        totalEpisodes: 12,
        name: "Hidden anime",
        imageCover: "anime.jpg",
    });
    await db.insert(animeList).values({
        id: 1,
        userId: 42,
        mediaId: 100,
        rating: 9,
        favorite: true,
        currentSeason: 1,
        currentEpisode: 12,
        status: Status.COMPLETED,
    });
    await db.insert(animeList).values({
        id: 2,
        userId: 43,
        mediaId: 100,
        rating: 9,
        favorite: true,
        currentSeason: 1,
        currentEpisode: 12,
        status: Status.COMPLETED,
    });
}
