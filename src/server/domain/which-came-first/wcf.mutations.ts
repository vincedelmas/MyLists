import * as wcfReads from "@/server/domain/which-came-first/wcf.reads";
import {MediaType} from "@/shared/utils/enums";
import {and, eq, inArray, isNull, sql} from "drizzle-orm";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {getMediaModule} from "@/server/domain/media/media.registries";
import {getDbClient, withTransaction} from "@/server/database/async-storage";
import {WCF_MAX_ROUNDS} from "@/shared/schemas/mini-games.schema";
import {WCF_MEDIA_TYPES, type WcfMediaType} from "@/shared/media-definitions/definition.registry";
import {whichCameFirstMedia, whichCameFirstRounds, whichCameFirstRuns} from "@/server/database/schema";


type ActiveRun = NonNullable<ReturnType<typeof wcfReads.getActiveRun>>;


const randomItem = <T>(items: T[]) => {
    return items[Math.floor(Math.random() * items.length)];
};


const findPairForRun = (activeRun: ActiveRun, minDays: number, maxDays: number | null, excludeRecent: boolean) => {
    const mediaTypes = activeRun.selectedMediaTypes;

    for (let attempt = 0; attempt < 50; attempt += 1) {
        const leftType = randomItem(mediaTypes);
        const rightType = randomItem(mediaTypes);

        const mediaPair = wcfReads.findPair(activeRun.id, leftType, rightType, minDays, maxDays, excludeRecent);
        if (mediaPair) {
            return mediaPair;
        }
    }
};


const tryCreateNextRound = (activeRun: ActiveRun) => {
    const difficulty = wcfReads.getGameDifficulty(activeRun.score + 1);
    const pair = findPairForRun(activeRun, difficulty.minDays, difficulty.maxDays, true)
        ?? findPairForRun(activeRun, difficulty.minDays, difficulty.maxDays, false);

    if (!pair) return;

    const [round] = getDbClient()
        .insert(whichCameFirstRounds)
        .values({
            runId: activeRun.id,
            leftMediaId: pair.leftMediaId,
            rightMediaId: pair.rightMediaId,
            roundNumber: activeRun.score + 1,
            leftMediaType: pair.leftMediaType,
            rightMediaType: pair.rightMediaType,
            leftReleaseDate: pair.leftReleaseDate,
            rightReleaseDate: pair.rightReleaseDate,
        })
        .returning()
        .all();

    return round;
};


export const createNextRound = (activeRun: ActiveRun) => {
    const round = tryCreateNextRound(activeRun);
    if (round) return round;

    const difficulty = wcfReads.getGameDifficulty(activeRun.score + 1);
    throw rpcErrors.BAD_REQUEST({ message: `No media pair available for the ${difficulty.label} difficulty.` });
};


export const deleteOpenRound = (roundId: number) => {
    getDbClient()
        .delete(whichCameFirstRounds)
        .where(and(eq(whichCameFirstRounds.id, roundId), isNull(whichCameFirstRounds.answeredAt)))
        .run();
};


export const curatePool = () => {
    const db = getDbClient();

    for (const mediaType of WCF_MEDIA_TYPES) {
        const popularMediaRefs = getMediaModule(mediaType).reads.getPopularMediaRefs();

        db.delete(whichCameFirstMedia)
            .where(eq(whichCameFirstMedia.mediaType, mediaType))
            .run();

        if (popularMediaRefs.length === 0) continue;

        db.insert(whichCameFirstMedia)
            .values(popularMediaRefs.map((media) => ({
                mediaType,
                mediaId: media.id,
                releaseDate: media.releaseDate,
            })))
            .run();
    }

    return wcfReads.countPool();
};


export const startRun = (userId: number, mediaTypes: WcfMediaType[]) => {
    withTransaction(() => {
        const poolCounts = wcfReads.countPool(mediaTypes);
        if (wcfReads.countPoolMedia(poolCounts) < 2) {
            throw rpcErrors.BAD_REQUEST({ message: "There are not enough media in the selected categories." });
        }

        const db = getDbClient();
        db.update(whichCameFirstRuns)
            .set({ status: "abandoned", completedAt: sql`CURRENT_TIMESTAMP` })
            .where(and(eq(whichCameFirstRuns.userId, userId), eq(whichCameFirstRuns.status, "active")))
            .run();

        const [newRun] = db
            .insert(whichCameFirstRuns)
            .values({ userId, selectedMediaTypes: mediaTypes })
            .returning()
            .all();

        createNextRound(newRun);
    });
};


export const answerRound = (userId: number, runId: number, roundId: number, selectedSide: "left" | "right") => {
    return withTransaction(() => {
        const db = getDbClient();
        const run = db
            .select()
            .from(whichCameFirstRuns)
            .where(and(
                eq(whichCameFirstRuns.id, runId),
                eq(whichCameFirstRuns.userId, userId),
                eq(whichCameFirstRuns.status, "active"),
            ))
            .get();
        if (!run) throw rpcErrors.BAD_REQUEST({ message: "Active game not found." });

        const round = db
            .select()
            .from(whichCameFirstRounds)
            .where(and(
                eq(whichCameFirstRounds.id, roundId),
                eq(whichCameFirstRounds.runId, runId),
                isNull(whichCameFirstRounds.answeredAt),
            ))
            .get();
        if (!round) throw rpcErrors.BAD_REQUEST({ message: "This round has already been answered." });

        const correctSide = round.leftReleaseDate < round.rightReleaseDate ? "left" : "right";
        const correct = selectedSide === correctSide;
        const [updatedRound] = db
            .update(whichCameFirstRounds)
            .set({ selectedSide, correct, answeredAt: sql`CURRENT_TIMESTAMP` })
            .where(and(eq(whichCameFirstRounds.id, roundId), isNull(whichCameFirstRounds.answeredAt)))
            .returning()
            .all();
        if (!updatedRound) throw rpcErrors.BAD_REQUEST({ message: "This round has already been answered." });

        const [updatedRun] = db
            .update(whichCameFirstRuns)
            .set(correct
                ? {
                    score: sql`${whichCameFirstRuns.score} + 1`,
                    status: sql`CASE
                        WHEN ${whichCameFirstRuns.score} + 1 >= ${WCF_MAX_ROUNDS} THEN 'won'
                        ELSE ${whichCameFirstRuns.status}
                    END`,
                    completedAt: sql`CASE
                        WHEN ${whichCameFirstRuns.score} + 1 >= ${WCF_MAX_ROUNDS} THEN CURRENT_TIMESTAMP
                        ELSE ${whichCameFirstRuns.completedAt}
                    END`,
                }
                : { status: "lost", completedAt: sql`CURRENT_TIMESTAMP` })
            .where(and(eq(whichCameFirstRuns.id, runId), eq(whichCameFirstRuns.status, "active")))
            .returning()
            .all();

        const dateDifferenceDays = Math.round(Math.abs(
            new Date(`${updatedRound.leftReleaseDate}T00:00:00Z`).getTime()
            - new Date(`${updatedRound.rightReleaseDate}T00:00:00Z`).getTime(),
        ) / (24 * 60 * 60 * 1000));

        let poolExhausted = false;
        if (correct && updatedRun.score < WCF_MAX_ROUNDS) {
            const nextRound = tryCreateNextRound(updatedRun);
            if (!nextRound) {
                db.update(whichCameFirstRuns)
                    .set({ status: "exhausted", completedAt: sql`CURRENT_TIMESTAMP` })
                    .where(and(
                        eq(whichCameFirstRuns.id, updatedRun.id),
                        eq(whichCameFirstRuns.status, "active"),
                    ))
                    .run();
                poolExhausted = true;
            }
        }

        return {
            selectedSide,
            dateDifferenceDays,
            score: updatedRun.score,
            correct,
            won: updatedRun.status === "won",
            poolExhausted,
            runEnded: updatedRun.status !== "active" || poolExhausted,
            correctSide,
            leftReleaseDate: updatedRound.leftReleaseDate,
            rightReleaseDate: updatedRound.rightReleaseDate,
        };
    });
};


export const abandonRun = (userId: number, runId: number) => {
    return withTransaction(() => {
        getDbClient()
            .update(whichCameFirstRuns)
            .set({ status: "abandoned", completedAt: sql`CURRENT_TIMESTAMP` })
            .where(and(
                eq(whichCameFirstRuns.id, runId),
                eq(whichCameFirstRuns.userId, userId),
                eq(whichCameFirstRuns.status, "active"),
            ))
            .run();
    });
};


export const resetStats = (userId: number) => {
    return withTransaction(() => {
        if (wcfReads.getActiveRun(userId)) {
            throw rpcErrors.BAD_REQUEST({ message: "Finish or abandon your active run before resetting statistics." });
        }

        getDbClient()
            .delete(whichCameFirstRuns)
            .where(eq(whichCameFirstRuns.userId, userId))
            .run();
    });
};


export const deletePoolMedia = (mediaType: MediaType, mediaIds: number[]) => {
    getDbClient()
        .delete(whichCameFirstMedia)
        .where(and(
            eq(whichCameFirstMedia.mediaType, mediaType),
            inArray(whichCameFirstMedia.mediaId, mediaIds),
        ))
        .run();
};
