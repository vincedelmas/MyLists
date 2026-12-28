import {MediaType} from "@/shared/utils/enums";
import * as mediadleReads from "@/server/domain/mediadle/mediadle.reads";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {toDateInputValue} from "@/shared/utils/formatting/date";
import {and, desc, eq, gte, notInArray, sql} from "drizzle-orm";
import {getMediaModule} from "@/server/domain/media/media.registries";
import {getDbClient, withTransaction} from "@/server/database/async-storage";
import {dailyMediadle, mediadleStats, movies, userMediadleProgress} from "@/server/database/schema";


export const createDailyMoviedle = () => {
    const alreadyUsedMoviesIds = getDbClient()
        .select({ mediaId: dailyMediadle.mediaId })
        .from(dailyMediadle)
        .where(eq(dailyMediadle.mediaType, MediaType.MOVIES))
        .orderBy(desc(dailyMediadle.date))
        .limit(200)
        .all()
        .map((r) => r.mediaId);

    const selectedMovie = getDbClient()
        .select()
        .from(movies)
        .where(and(notInArray(movies.id, alreadyUsedMoviesIds), gte(movies.voteCount, 700)))
        .orderBy(sql`RANDOM()`)
        .get();

    if (!selectedMovie) {
        throw rpcErrors.BAD_REQUEST({ message: "No movies found to create a daily mediadle." });
    }

    const [newMoviedle] = getDbClient()
        .insert(dailyMediadle)
        .values({
            mediaId: selectedMovie.id,
            mediaType: MediaType.MOVIES,
            date: toDateInputValue(new Date(), { timeZone: "utc" }),
        })
        .returning()
        .all();

    return newMoviedle;
};


export const createUserProgress = (userId: number, mediadleId: number) => {
    const [newUserProgress] = getDbClient()
        .insert(userMediadleProgress)
        .values({
            userId,
            attempts: 0,
            succeeded: false,
            completed: false,
            dailyMediadleId: mediadleId,
        })
        .returning()
        .all();

    return newUserProgress;
};


export const addGuess = (userId: number, guess: string) => {
    return withTransaction(() => {
        const todayMediadle = mediadleReads.getTodayMoviedle();
        if (!todayMediadle) {
            throw rpcErrors.BAD_REQUEST({ message: "Today's mediadle not found" });
        }

        const progress = mediadleReads.getUserProgress(userId, todayMediadle.id);
        if (!progress) throw rpcErrors.BAD_REQUEST({ message: "Progress not found" });
        if (progress.completed) throw rpcErrors.BAD_REQUEST({ message: "Mediadle already completed" });

        const selectedMovie = getMediaModule(MediaType.MOVIES).service.findById(todayMediadle.mediaId);
        if (!selectedMovie) throw new Error("mediaId for mediadle not found");

        const correct = selectedMovie.name.toLowerCase().trim() === guess.toLowerCase().trim();
        const potentialAttempts = progress.attempts + 1;
        const isCompleted = correct || (potentialAttempts >= todayMediadle.pixelationLevels);

        const [updatedProgress] = getDbClient()
            .update(userMediadleProgress)
            .set({
                completed: isCompleted,
                succeeded: correct,
                attempts: sql`${userMediadleProgress.attempts} + 1`,
                completionTime: isCompleted ? sql`datetime('now')` : undefined,
            })
            .where(and(
                eq(userMediadleProgress.userId, userId),
                eq(userMediadleProgress.dailyMediadleId, todayMediadle.id),
                eq(userMediadleProgress.completed, false),
            ))
            .returning()
            .all();

        if (updatedProgress.completed) {
            let stats = mediadleReads.getUserStats(userId);
            if (!stats) {
                [stats] = getDbClient()
                    .insert(mediadleStats)
                    .values({
                        userId,
                        mediaType: todayMediadle.mediaType,
                        streak: 0,
                        totalWon: 0,
                        bestStreak: 0,
                        totalPlayed: 0,
                        averageAttempts: 0,
                    })
                    .returning(mediadleReads.userStatsSelection)
                    .all();
            }

            const attempts = updatedProgress.attempts!;
            getDbClient()
                .update(mediadleStats)
                .set({
                    totalPlayed: sql`CASE
                        WHEN ${isCompleted} THEN ${mediadleStats.totalPlayed} + 1
                        ELSE ${mediadleStats.totalPlayed}
                    END`,
                    totalWon: sql`CASE
                        WHEN ${correct} THEN ${mediadleStats.totalWon} + 1
                        ELSE ${mediadleStats.totalWon}
                    END`,
                    streak: sql`CASE
                        WHEN ${isCompleted} THEN
                            CASE
                                WHEN ${correct} THEN ${mediadleStats.streak} + 1
                                ELSE 0
                            END
                        ELSE ${mediadleStats.streak}
                    END`,
                    bestStreak: sql`CASE
                        WHEN ${isCompleted} AND ${correct} AND ${mediadleStats.streak} + 1 > ${mediadleStats.bestStreak}
                        THEN ${mediadleStats.streak} + 1
                        ELSE
                            CASE
                                WHEN ${mediadleStats.bestStreak} > ${mediadleStats.streak} THEN ${mediadleStats.bestStreak}
                                ELSE ${mediadleStats.streak}
                            END
                    END`,
                    averageAttempts: sql`CASE
                        WHEN ${isCompleted} THEN
                            CASE
                                WHEN ${mediadleStats.totalPlayed} = 0 THEN ${attempts}
                                ELSE ((${mediadleStats.averageAttempts} * ${mediadleStats.totalPlayed} + ${attempts}) / (${mediadleStats.totalPlayed} + 1))
                            END
                        ELSE ${mediadleStats.averageAttempts}
                    END`,
                })
                .where(eq(mediadleStats.id, stats.id))
                .run();
        }

        return {
            correct,
            completed: isCompleted,
        };
    });
};
