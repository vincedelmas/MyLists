import {serverEnv} from "@/env/server";
import {logger} from "@/lib/server/core/logger";
import {apiCallRollup} from "@/lib/server/database/schema";
import {getDbClient} from "@/lib/server/database/async-storage";
import {getRedisConnection} from "@/lib/server/core/redis-client";
import {getRollupKey, PENDING_ROLLUPS_KEY, TWO_DAYS_CACHE_TTL_S} from "@/lib/server/core/cache-keys";


type RecordCallParams = {
    status?: number;
    success: boolean;
    startedAt: number;
    errorName?: string;
};


export const recordProviderCall = async (consumeKey: string, params: RecordCallParams) => {
    if (!serverEnv.REDIS_ENABLED) return;

    try {
        const redis = await getRedisConnection();

        const calledAtMs = Date.now();
        const durationMs = calledAtMs - params.startedAt;
        const bucketStartMs = Math.floor(calledAtMs / 60_000) * 60_000;
        const rollupKey = getRollupKey(bucketStartMs, consumeKey);

        await redis
            .pipeline()
            .zadd(PENDING_ROLLUPS_KEY, bucketStartMs, `${bucketStartMs}|${consumeKey}`)
            .hincrby(rollupKey, "total", 1)
            .hincrby(rollupKey, "errors", params.success ? 0 : 1)
            .hincrby(rollupKey, "durationMsTotal", durationMs)
            .expire(rollupKey, TWO_DAYS_CACHE_TTL_S)
            .exec();
    }
    catch (err) {
        logger.warn({ err, consumeKey, status: params.status }, "Failed to record provider API call");
    }
};


export const flushProviderApiRedisRollups = async (cutoffMinuteMs?: number) => {
    if (!serverEnv.REDIS_ENABLED) return { flushed: 0 };

    const redis = await getRedisConnection();
    const cutOff = cutoffMinuteMs ?? (Math.floor(Date.now() / 60_000) * 60_000) - 60_000;

    let flushed = 0;
    const members = await redis.zrangebyscore(PENDING_ROLLUPS_KEY, 0, cutOff);

    for (const member of members) {
        const [bucket, provider] = member.split("|");
        const bucketStartMs = Number(bucket);

        if (!provider || !Number.isFinite(bucketStartMs)) {
            await redis.zrem(PENDING_ROLLUPS_KEY, member);
            continue;
        }

        const lockKey = `api-monitor:rollups:lock:${member}`;
        const lockAcquired = await redis.set(lockKey, "1", "EX", 120, "NX");
        if (lockAcquired !== "OK") {
            continue;
        }

        const rollupKey = getRollupKey(bucketStartMs, provider);

        try {
            const rollupData = await redis.hgetall(rollupKey);
            const total = Number(rollupData.total ?? 0);
            if (total <= 0) {
                await redis.zrem(PENDING_ROLLUPS_KEY, member);
                continue;
            }

            const errors = Number(rollupData.errors ?? 0);
            const durationMsTotal = Number(rollupData.durationMsTotal ?? 0);

            await getDbClient()
                .insert(apiCallRollup)
                .values({
                    total,
                    errors,
                    provider,
                    bucketStartMs,
                    durationMsTotal,
                    statusCounts: {},
                    maxSecondBurst: 0,
                    bucketStart: new Date(bucketStartMs).toISOString(),
                })
                .onConflictDoUpdate({
                    target: [apiCallRollup.bucketStartMs, apiCallRollup.provider],
                    set: {
                        total,
                        errors,
                        durationMsTotal,
                    },
                });

            await redis
                .pipeline()
                .del(rollupKey)
                .zrem(PENDING_ROLLUPS_KEY, member)
                .exec();

            flushed += 1;
        }
        finally {
            await redis.del(lockKey);
        }
    }

    return { flushed };
};
