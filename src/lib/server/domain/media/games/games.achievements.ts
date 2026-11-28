import {getDbClient} from "@/lib/server/database/async-storage";
import {AchievementCategory, Status} from "@/lib/utils/enums";
import {games, gamesCompanies, gamesList} from "@/lib/server/database/schema";
import {gamesDefinition} from "@/lib/media-definitions/games/games.definition";
import {GamesServerDefinition} from "@/lib/media-definitions/games/games.definition.server";
import {and, asc, count, countDistinct, desc, eq, gte, inArray, isNotNull, ne, notInArray, sql} from "drizzle-orm";
import {createAchievementQueries, memoizeEvaluation, pickTopPerUser, summarizeLabeledRows} from "@/lib/server/domain/media/base/achievements-queries";
import {AchievementCalculation, AchievementEvaluationScope, defineAchievementCatalog} from "@/lib/server/domain/achievements/achievement-catalog";


const GAMES_STATS_MEMO_KEY = Symbol("gamesCompletedStats");
const GAMES_PERFECT_MEMO_KEY = Symbol("gamesPerfectGames");


export const createGamesAchievementCatalog = (definition: GamesServerDefinition) => {
    const { identity, repository } = definition;
    const { minutesPerInputUnit } = gamesDefinition.progress.timing;
    const queries = createAchievementQueries(repository);

    const getCompletedStats = (userId?: number, scope?: AchievementEvaluationScope) => {
        return memoizeEvaluation(scope, GAMES_STATS_MEMO_KEY, () => {
            return getDbClient()
                .select({
                    userId: gamesList.userId,
                    completed: count(gamesList.mediaId),
                    shortCount: sql<number>`COALESCE(SUM(CASE WHEN ${gamesList.playtime} > 0 AND ${gamesList.playtime} <= 300 THEN 1 ELSE 0 END), 0)`,
                    retroCount: sql<number>`COALESCE(SUM(CASE WHEN ${games.releaseDate} GLOB '[12][0-9][0-9][0-9]*' AND ${games.releaseDate} < '2005' THEN 1 ELSE 0 END), 0)`,
                })
                .from(gamesList)
                .innerJoin(games, eq(gamesList.mediaId, games.id))
                .where(and(eq(gamesList.status, Status.COMPLETED), queries.userFilter(userId)))
                .groupBy(gamesList.userId)
                .all();
        });
    };

    const pickStat = (field: "completed" | "shortCount" | "retroCount"): AchievementCalculation =>
        (userId, scope) => getCompletedStats(userId, scope).map((row) => ({ userId: row.userId, value: row[field] }));

    const completedGames = pickStat("completed");

    const timeSpentHours: AchievementCalculation = (userId) => {
        return getDbClient()
            .select({
                userId: gamesList.userId,
                value: sql<number>`CAST(COALESCE(SUM(${gamesList.playtime}), 0) AS REAL) / ${minutesPerInputUnit}`,
            })
            .from(gamesList)
            .where(queries.userFilter(userId))
            .groupBy(gamesList.userId)
            .all();
    };

    const platforms: AchievementCalculation = (userId) => {
        return getDbClient()
            .select({
                userId: gamesList.userId,
                value: countDistinct(gamesList.platform),
            })
            .from(gamesList)
            .where(and(
                isNotNull(gamesList.platform),
                notInArray(gamesList.status, [Status.DROPPED, Status.PLANNED]),
                queries.userFilter(userId),
            ))
            .groupBy(gamesList.userId)
            .all();
    };

    const perspectives: AchievementCalculation = (userId) => {
        return getDbClient()
            .select({
                userId: gamesList.userId,
                value: countDistinct(games.playerPerspective),
            })
            .from(gamesList)
            .innerJoin(games, eq(gamesList.mediaId, games.id))
            .where(and(
                isNotNull(games.playerPerspective),
                ne(games.playerPerspective, ""),
                notInArray(gamesList.status, [Status.DROPPED, Status.PLANNED]),
                queries.userFilter(userId),
            ))
            .groupBy(gamesList.userId)
            .all();
    };

    const longGames: AchievementCalculation = (userId) => {
        return getDbClient()
            .select({ userId: gamesList.userId, value: count(gamesList.mediaId) })
            .from(gamesList)
            .where(and(
                gte(gamesList.playtime, 6000),
                inArray(gamesList.status, [Status.IN_PROGRESS, Status.COMPLETED, Status.ENDLESS, Status.MULTIPLAYER]),
                queries.userFilter(userId),
            ))
            .groupBy(gamesList.userId)
            .all();
    };

    const foreverGames: AchievementCalculation = (userId, scope) => {
        const query = getDbClient()
            .select({
                userId: gamesList.userId,
                label: games.name,
            })
            .from(gamesList)
            .innerJoin(games, eq(gamesList.mediaId, games.id))
            .where(and(
                gte(gamesList.playtime, 6000),
                inArray(gamesList.status, [Status.ENDLESS, Status.MULTIPLAYER]),
                queries.userFilter(userId),
                scope?.mediaId !== undefined ? eq(gamesList.mediaId, scope.mediaId) : undefined,
            ))
            .orderBy(desc(gamesList.playtime), asc(games.name));

        if (userId !== undefined) {
            const match = query.limit(1).get();
            if (match) return [{ userId: match.userId, value: 1, label: match.label }];
            return scope?.mediaId !== undefined ? [{ userId, value: 0, monotonic: true }] : [];
        }

        return summarizeLabeledRows(query.all());
    };

    const developer: AchievementCalculation = (userId, scope) => {
        if (userId !== undefined && scope?.mediaId !== undefined) {
            const top = getDbClient().get<{ userId: number; label: string; value: number }>(sql`
                SELECT gl.user_id AS userId, gc.name AS label, COUNT(DISTINCT gl.media_id) AS value
                FROM games_companies target_gc
                CROSS JOIN games_companies gc ON gc.name = target_gc.name AND gc.developer = 1
                CROSS JOIN games_list gl ON gl.media_id = gc.media_id
                    AND gl.user_id = ${userId}
                    AND gl.status NOT IN (${Status.DROPPED}, ${Status.PLANNED})
                WHERE target_gc.media_id = ${scope.mediaId}
                  AND target_gc.developer = 1
                GROUP BY gl.user_id, gc.name
                ORDER BY value DESC, gc.name ASC
                LIMIT 1
            `);

            return top ? [{ ...top, monotonic: true }] : [{ userId, value: 0, monotonic: true }];
        }

        const countCol = countDistinct(gamesList.mediaId);
        const base = getDbClient()
            .select({
                userId: gamesList.userId,
                label: gamesCompanies.name,
                count: countCol,
            })
            .from(gamesList)
            .innerJoin(gamesCompanies, eq(gamesList.mediaId, gamesCompanies.mediaId))
            .where(and(
                notInArray(gamesList.status, [Status.DROPPED, Status.PLANNED]),
                eq(gamesCompanies.developer, true),
                queries.userFilter(userId),
            ))
            .groupBy(gamesList.userId, gamesCompanies.name);

        if (userId !== undefined) {
            const top = base.orderBy(desc(countCol), asc(gamesCompanies.name)).limit(1).get();
            return top ? [{ userId: top.userId, value: top.count, label: top.label }] : [];
        }

        return pickTopPerUser(base.all());
    };

    const perfectGames: AchievementCalculation = (userId, scope) => {
        return memoizeEvaluation(scope, GAMES_PERFECT_MEMO_KEY, () => {
            const rows = getDbClient()
                .select({
                    userId: gamesList.userId,
                    label: games.name,
                })
                .from(gamesList)
                .innerJoin(games, eq(gamesList.mediaId, games.id))
                .where(and(
                    isNotNull(gamesList.achievementsTotal),
                    gte(gamesList.achievementsTotal, 1),
                    eq(gamesList.achievementsUnlocked, gamesList.achievementsTotal),
                    queries.userFilter(userId),
                ))
                .orderBy(desc(gamesList.lastUpdated), asc(games.name))
                .all();

            return summarizeLabeledRows(rows);
        });
    };

    const perfectGamesCount: AchievementCalculation = (userId, scope) =>
        perfectGames(userId, scope).map(({ userId: uid, value }) => ({ userId: uid, value }));

    return defineAchievementCatalog({
        category: AchievementCategory.GAMES,
        mediaType: identity.mediaType,
        entries: {
            games_first: {
                name: "Press Start",
                description: "Complete your very first game. The tutorial is officially over.",
                icon: "gamepad",
                shape: "circle",
                pattern: "rings",
                target: 1,
                triggers: ["completed"],
                calculate: completedGames,
            },
            games_10: {
                name: "Quest Log Clearing",
                description: "Complete 10 games. Credits rolled, next adventure queued.",
                icon: "joystick",
                shape: "circle",
                pattern: "rings",
                target: 10,
                triggers: ["completed"],
                calculate: completedGames,
            },
            games_25: {
                name: "Side-Quest Regular",
                description: "Complete 25 games without getting permanently sidetracked by collectibles.",
                icon: "controller",
                shape: "octagon",
                pattern: "rays",
                target: 25,
                triggers: ["completed"],
                calculate: completedGames,
            },
            games_100: {
                name: "Gaming Completionist",
                description: "Complete 100 games, conquering the endless backlog one boss fight at a time.",
                icon: "crown",
                shape: "shield",
                pattern: "rays",
                target: 100,
                triggers: ["completed"],
                calculate: completedGames,
            },
            games_hours_500: {
                name: "Time Sink Extraordinaire",
                description: "Log 500 hours of total playtime across your gaming library.",
                icon: "clockwork",
                shape: "octagon",
                pattern: "rings",
                target: 500,
                triggers: ["progress", "completed", "active-status"],
                calculate: timeSpentHours,
            },
            games_hours_2500: {
                name: "No-Life Legend",
                description: "Log 2,500 hours of playtime. That's over 100 full days in virtual worlds.",
                icon: "castle",
                shape: "shield",
                pattern: "rays",
                target: 2500,
                triggers: ["progress", "completed", "active-status"],
                calculate: timeSpentHours,
            },
            games_developer_5: {
                name: "Devoted Fan",
                description: "Play 5 games by the same developer. Unwavering studio loyalty.",
                icon: "swords",
                shape: "hex",
                pattern: "rays",
                target: 5,
                triggers: ["completed", "active-status"],
                calculate: developer,
            },
            games_platforms_5: {
                name: "Platform Hopper",
                description: "Play games across 5 different platforms, leaving no console unturned.",
                icon: "joystick",
                shape: "hex",
                pattern: "rings",
                target: 5,
                triggers: ["platform", "completed", "active-status"],
                calculate: platforms,
            },
            games_perspectives_4: {
                name: "Point of View",
                description: "Play games across 4 different player perspectives, from first-person to isometric.",
                icon: "eyeball",
                shape: "hex",
                pattern: "dots",
                target: 4,
                triggers: ["completed", "active-status"],
                calculate: perspectives,
            },
            games_short_8: {
                name: "Bite-Sized Quest",
                description: "Complete 8 games with 5 hours or less logged. Short adventures that pack a punch.",
                icon: "stopwatch",
                shape: "circle",
                pattern: "rings",
                target: 8,
                triggers: ["progress", "completed"],
                calculate: pickStat("shortCount"),
            },
            games_long_5: {
                name: "100-Hour Club",
                description: "Put 100+ hours into 5 different games. Your save files are basically epics.",
                icon: "hourglass",
                shape: "octagon",
                pattern: "rays",
                target: 5,
                triggers: ["progress", "completed", "active-status"],
                calculate: longGames,
            },
            games_forever_1: {
                name: "Forever Game",
                description: "Log 100+ hours in an Endless or Multiplayer game. No credits screen in sight.",
                icon: "infinity",
                shape: "octagon",
                pattern: "rings",
                target: 1,
                triggers: ["progress", "completed", "active-status"],
                calculate: foreverGames,
            },
            games_retro_5: {
                name: "Retro Gamer",
                description: "Complete 5 games released before 2005. Blowing on cartridges optional.",
                icon: "retro-controller",
                shape: "hex",
                pattern: "rays",
                target: 5,
                triggers: ["completed"],
                calculate: pickStat("retroCount"),
            },
            games_genres_8: {
                name: "All-Rounder",
                description: "Play games across 8 different genres, from cozy indies to boss rushes.",
                icon: "compass",
                shape: "hex",
                pattern: "dots",
                target: 8,
                triggers: ["completed", "active-status"],
                calculate: queries.countDistinctGenres(notInArray(gamesList.status, [Status.DROPPED, Status.PLANNED])),
            },
            games_perfect_1: {
                name: "Achievement-ception",
                description: "Reach 100% in-game achievements on a tracked game. An achievement for achievements.",
                icon: "trophy",
                shape: "octagon",
                pattern: "rays",
                target: 1,
                triggers: ["game-achievements"],
                calculate: perfectGames,
            },
            games_perfect_10: {
                name: "Trophy Hunter",
                description: "Reach 100% in-game achievements on 10 tracked games. Certified completionist.",
                icon: "diamond-trophy",
                shape: "shield",
                pattern: "rays",
                target: 10,
                triggers: ["game-achievements"],
                calculate: perfectGamesCount,
            },
        },
    });
};
