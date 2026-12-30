import {MediaType} from "@/shared/utils/enums";
import {getImageUrl} from "@/server/core/images/image-url";
import {getDbClient} from "@/server/database/async-storage";
import {and, desc, eq, gt, inArray, isNull, or, sql} from "drizzle-orm";
import {whichCameFirstMedia, whichCameFirstRounds, whichCameFirstRuns} from "@/server/database/schema";


type WcfPair = {
    leftMediaId: number;
    rightMediaId: number;
    leftReleaseDate: string;
    leftMediaType: MediaType;
    rightReleaseDate: string;
    rightMediaType: MediaType;
};


const GAME_DIFFICULTY = [
    { tier: 1, fromRound: 1, toRound: 3, minDays: 3652, maxDays: 14610, label: "10–40 years" },
    { tier: 2, fromRound: 4, toRound: 7, minDays: 1826, maxDays: 3651, label: "5–10 years" },
    { tier: 3, fromRound: 8, toRound: 12, minDays: 731, maxDays: 1825, label: "2–5 years" },
    { tier: 4, fromRound: 13, toRound: 20, minDays: 365, maxDays: 730, label: "1–2 years" },
    { tier: 5, fromRound: 21, toRound: 30, minDays: 90, maxDays: 364, label: "3–12 months" },
] as const;


export const countPoolMedia = (poolCounts: { count: number }[]) => {
    return poolCounts.reduce((total, row) => total + row.count, 0);
};


export const getGameDifficulty = (round: number) => {
    return GAME_DIFFICULTY.find(tier => round >= tier.fromRound && round <= tier.toRound) ?? GAME_DIFFICULTY.at(-1)!;
};


export const countPool = (mediaTypes?: MediaType[]) => {
    return getDbClient()
        .select({
            count: sql<number>`count(*)`,
            mediaType: whichCameFirstMedia.mediaType,
        })
        .from(whichCameFirstMedia)
        .where(mediaTypes?.length ? inArray(whichCameFirstMedia.mediaType, mediaTypes) : undefined)
        .groupBy(whichCameFirstMedia.mediaType)
        .all();
};


export const findPair = (runId: number, leftType: MediaType, rightType: MediaType, minDays: number, maxDays: number | null, excludeRecent: boolean) => {
    const db = getDbClient();
    const totalLeft = db.get<{ cnt: number }>(sql`
        SELECT COUNT(*) AS cnt
        FROM which_came_first_media
        WHERE media_type = ${leftType}
          AND release_date <= date('now')
    `)?.cnt ?? 0;

    if (totalLeft === 0) return undefined;

    const randomOffset = Math.floor(Math.random() * totalLeft);
    const recentCteBody = sql`recent AS (
        SELECT left_media_type, left_media_id, right_media_type, right_media_id
        FROM which_came_first_rounds
        WHERE run_id = ${runId}
        ORDER BY round_number DESC
        LIMIT 10
    )`;
    const recentCte = excludeRecent ? sql`${recentCteBody},` : sql``;

    // Avoid sorting the full pool with ORDER BY random(); probe a random index slot first.
    let first = db.get<{ media_id: number; media_type: MediaType; release_date: string }>(sql`
        ${excludeRecent ? sql`WITH ${recentCte} picked AS (` : sql`WITH picked AS (`}
            SELECT media_id, media_type, release_date
            FROM which_came_first_media
            WHERE media_type = ${leftType}
              AND release_date <= date('now')
            LIMIT 1 OFFSET ${randomOffset}
        )
        SELECT first_candidate.media_id, first_candidate.media_type, first_candidate.release_date
        FROM picked first_candidate
        WHERE 1 = 1
            ${excludeRecent ? recentMediaFilter("first_candidate") : sql``}
    `);

    if (!first && excludeRecent) {
        first = db.get<{ media_id: number; media_type: MediaType; release_date: string }>(sql`
            WITH ${recentCte}
            candidates AS (
                SELECT media_id, media_type, release_date
                FROM which_came_first_media first_candidate
                WHERE first_candidate.media_type = ${leftType}
                  AND first_candidate.release_date <= date('now')
                  ${recentMediaFilter("first_candidate")}
            )
            SELECT media_id, media_type, release_date
            FROM candidates
            ORDER BY random()
            LIMIT 1
        `);
    }

    if (!first) return undefined;

    const lowerOffset = `-${minDays} days`;
    const upperOffset = `+${minDays} days`;
    const dateFilter = maxDays === null
        ? sql`(
            second_candidate.release_date <= date(${first.release_date}, ${lowerOffset})
            OR second_candidate.release_date >= date(${first.release_date}, ${upperOffset})
        )`
        : sql`(
            second_candidate.release_date BETWEEN date(${first.release_date}, ${`-${maxDays} days`}) AND date(${first.release_date}, ${lowerOffset})
            OR second_candidate.release_date BETWEEN date(${first.release_date}, ${upperOffset}) AND date(${first.release_date}, ${`+${maxDays} days`})
        )`;

    return db.get<WcfPair>(sql`
        ${excludeRecent ? sql`WITH ${recentCteBody}` : sql``}
        SELECT
            ${first.media_type} AS leftMediaType,
            ${first.media_id} AS leftMediaId,
            ${first.release_date} AS leftReleaseDate,
            second_candidate.media_type AS rightMediaType,
            second_candidate.media_id AS rightMediaId,
            second_candidate.release_date AS rightReleaseDate
        FROM which_came_first_media second_candidate
        WHERE second_candidate.media_type = ${rightType}
          AND second_candidate.release_date <= date('now')
          AND ${dateFilter}
          AND NOT (
              second_candidate.media_type = ${first.media_type}
              AND second_candidate.media_id = ${first.media_id}
          )
          ${excludeRecent ? recentMediaFilter("second_candidate") : sql``}
          AND NOT EXISTS (
              SELECT 1
              FROM which_came_first_rounds played
              WHERE played.run_id = ${runId}
                AND (
                    (
                        played.left_media_type = ${first.media_type}
                        AND played.left_media_id = ${first.media_id}
                        AND played.right_media_type = second_candidate.media_type
                        AND played.right_media_id = second_candidate.media_id
                    )
                    OR (
                        played.left_media_type = second_candidate.media_type
                        AND played.left_media_id = second_candidate.media_id
                        AND played.right_media_type = ${first.media_type}
                        AND played.right_media_id = ${first.media_id}
                    )
                )
          )
        ORDER BY random()
        LIMIT 1
    `);
};


export const getActiveRun = (userId: number) => {
    return getDbClient()
        .select()
        .from(whichCameFirstRuns)
        .where(and(eq(whichCameFirstRuns.userId, userId), eq(whichCameFirstRuns.status, "active")))
        .orderBy(desc(whichCameFirstRuns.id))
        .get();
};


export const getActiveRound = (runId: number) => {
    return getDbClient()
        .select()
        .from(whichCameFirstRounds)
        .where(and(eq(whichCameFirstRounds.runId, runId), isNull(whichCameFirstRounds.answeredAt)))
        .get();
};


export const getStats = (userId: number) => {
    const runStats = getDbClient()
        .select({
            runsPlayed: sql<number>`count(*)`,
            bestScore: sql<number>`coalesce(max(${whichCameFirstRuns.score}), 0)`,
            averageScore: sql<number>`coalesce(avg(${whichCameFirstRuns.score}), 0)`,
        })
        .from(whichCameFirstRuns)
        .where(and(
            eq(whichCameFirstRuns.userId, userId),
            or(
                eq(whichCameFirstRuns.status, "won"),
                eq(whichCameFirstRuns.status, "lost"),
                eq(whichCameFirstRuns.status, "exhausted"),
                and(eq(whichCameFirstRuns.status, "abandoned"), gt(whichCameFirstRuns.score, 0)),
            ),
        ))
        .get();

    const answerStats = getDbClient()
        .select({
            totalAnswers: sql<number>`count(*)`,
            highestRound: sql<number>`coalesce(max(${whichCameFirstRounds.roundNumber}), 0)`,
            correctAnswers: sql<number>`coalesce(sum(CASE WHEN ${whichCameFirstRounds.correct} = 1 THEN 1 ELSE 0 END), 0)`,
        })
        .from(whichCameFirstRounds)
        .innerJoin(whichCameFirstRuns, eq(whichCameFirstRounds.runId, whichCameFirstRuns.id))
        .where(and(
            eq(whichCameFirstRuns.userId, userId),
            or(eq(whichCameFirstRounds.correct, true), eq(whichCameFirstRounds.correct, false)),
        ))
        .get();

    return {
        bestScore: runStats?.bestScore ?? 0,
        runsPlayed: runStats?.runsPlayed ?? 0,
        averageScore: runStats?.averageScore ?? 0,
        highestRound: answerStats?.highestRound ?? 0,
        totalAnswers: answerStats?.totalAnswers ?? 0,
        correctAnswers: answerStats?.correctAnswers ?? 0,
    };
};


export const getLeaderboard = (currentUserId: number) => {
    const rows = getDbClient().all<{
        rank: number;
        name: string;
        userId: number;
        bestScore: number;
        runsPlayed: number;
        perfectRuns: number;
        image: string | null;
        averageScore: number;
        totalAnswers: number;
        correctAnswers: number;
    }>(sql`
        WITH completed_runs AS (
            SELECT runs.*
            FROM which_came_first_runs runs
            WHERE (
                runs.status IN ('won', 'lost', 'exhausted')
                OR (runs.status = 'abandoned' AND runs.score > 0)
            )
            AND EXISTS (
                SELECT 1
                FROM which_came_first_rounds rounds
                WHERE rounds.run_id = runs.id
                    AND rounds.correct IS NOT NULL
            )
        ),
        run_stats AS (
            SELECT
                user_id,
                COUNT(*) AS runs_played,
                COALESCE(SUM(CASE WHEN status = 'won' THEN 1 ELSE 0 END), 0) AS perfect_runs,
                COALESCE(MAX(score), 0) AS best_score,
                COALESCE(AVG(score), 0) AS average_score
            FROM completed_runs
            GROUP BY user_id
        ),
        answer_stats AS (
            SELECT
                runs.user_id,
                COUNT(rounds.id) AS total_answers,
                COALESCE(SUM(CASE WHEN rounds.correct = 1 THEN 1 ELSE 0 END), 0) AS correct_answers
            FROM completed_runs runs
            INNER JOIN which_came_first_rounds rounds ON rounds.run_id = runs.id
            WHERE rounds.correct IS NOT NULL
            GROUP BY runs.user_id
        ),
        ranked_players AS (
            SELECT
                ROW_NUMBER() OVER (
                    ORDER BY
                        run_stats.best_score DESC,
                        run_stats.perfect_runs DESC,
                        run_stats.average_score DESC,
                        run_stats.runs_played DESC,
                        u.name ASC,
                        u.id ASC
                ) AS rank,
                u.id AS userId,
                u.name AS name,
                u.image AS image,
                run_stats.runs_played AS runsPlayed,
                run_stats.perfect_runs AS perfectRuns,
                run_stats.best_score AS bestScore,
                run_stats.average_score AS averageScore,
                answer_stats.total_answers AS totalAnswers,
                answer_stats.correct_answers AS correctAnswers
            FROM run_stats
            INNER JOIN "user" u ON u.id = run_stats.user_id
            INNER JOIN answer_stats ON answer_stats.user_id = run_stats.user_id
        )
        SELECT *
        FROM ranked_players
        WHERE rank <= 10 OR userId = ${currentUserId}
        ORDER BY rank ASC
    `).map((row) => ({
        name: row.name,
        rank: Number(row.rank),
        userId: Number(row.userId),
        bestScore: Number(row.bestScore),
        runsPlayed: Number(row.runsPlayed),
        perfectRuns: Number(row.perfectRuns),
        averageScore: Number(row.averageScore),
        image: row.image ? getImageUrl("profile-covers", row.image) : null,
        accuracy: Number(row.totalAnswers) > 0 ? (Number(row.correctAnswers) / Number(row.totalAnswers)) * 100 : 0,
    }));

    return {
        entries: rows.filter((entry) => entry.rank <= 10),
        currentUserEntry: rows.find((entry) => entry.userId === currentUserId) ?? null,
    };
};


const recentMediaFilter = (alias: "first_candidate" | "second_candidate") => {
    const candidate = sql.raw(alias);
    return sql`
        AND NOT EXISTS (
            SELECT 1
            FROM recent
            WHERE (
                recent.left_media_type = ${candidate}.media_type
                AND recent.left_media_id = ${candidate}.media_id
            ) OR (
                recent.right_media_type = ${candidate}.media_type
                AND recent.right_media_id = ${candidate}.media_id
            )
        )
    `;
};
