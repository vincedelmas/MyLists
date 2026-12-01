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


export const getProviderApiRedisSnapshot = async () => {
    if (!serverEnv.REDIS_ENABLED) return null;

    const redis = await getRedisConnection();

    const pipeline = redis.pipeline();
    const currentSecond = Math.floor(Date.now() / 1000);
    const seconds = Array.from({ length: 60 }, (_value, idx) => currentSecond - idx);

    for (const second of seconds) {
        pipeline.hgetall(`api-monitor:second:${second}`);
    }

    const rows = await pipeline.exec();
    if (!rows) return null;

    let lastMinuteTotal = 0;
    let peakSecondCount = 0;
    let currentSecondTotal = 0;
    let peakSecondAt: string | null = null;

    rows.forEach(([err, value], idx) => {
        if (err || !value) return;

        const second = seconds[idx] ?? currentSecond;
        const total = Number((value as Record<string, string>).total ?? 0);

        lastMinuteTotal += total;
        if (idx === 0) currentSecondTotal = total;

        if (total > peakSecondCount) {
            peakSecondCount = total;
            peakSecondAt = new Date(second * 1000).toISOString();
        }
    });

    return {
        peakSecondAt,
        lastMinuteTotal,
        peakSecondCount,
        currentSecondTotal,
        avgPerSecondLastMinute: Math.round((lastMinuteTotal / 60) * 100) / 100,
    };
};


export const recordProviderCall = async (consumeKey: string, params: RecordCallParams) => {
    if (!serverEnv.REDIS_ENABLED) return;

    try {
        const redis = await getRedisConnection();

        const calledAtMs = Date.now();
        const second = Math.floor(calledAtMs / 1000);
        const durationMs = calledAtMs - params.startedAt;

        const secondInMinute = second % 60;
        const bucketStartMs = Math.floor(calledAtMs / 60_000) * 60_000;
        const statusKey = String(params.status ?? params.errorName ?? "network-error");

        await redis
            .pipeline()
            .zadd(PENDING_ROLLUPS_KEY, bucketStartMs, `${bucketStartMs}|${consumeKey}`)
            .hincrby(getRollupKey(bucketStartMs, consumeKey), "total", 1)
            .hincrby(getRollupKey(bucketStartMs, consumeKey), "errors", params.success ? 0 : 1)
            .hincrby(getRollupKey(bucketStartMs, consumeKey), "durationMsTotal", durationMs)
            .hincrby(getRollupKey(bucketStartMs, consumeKey, { statuses: true }), statusKey, 1)
            .hincrby(getRollupKey(bucketStartMs, consumeKey, { seconds: true }), String(secondInMinute), 1)
            .hincrby(`api-monitor:second:${second}`, consumeKey, 1)
            .hincrby(`api-monitor:second:${second}`, "total", 1)
            .expire(getRollupKey(bucketStartMs, consumeKey), TWO_DAYS_CACHE_TTL_S)
            .expire(getRollupKey(bucketStartMs, consumeKey, { seconds: true }), TWO_DAYS_CACHE_TTL_S)
            .expire(getRollupKey(bucketStartMs, consumeKey, { statuses: true }), TWO_DAYS_CACHE_TTL_S)
            .expire(`api-monitor:second:${second}`, 60 * 60)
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
        const secondsKey = getRollupKey(bucketStartMs, provider, { seconds: true });
        const statusKey = getRollupKey(bucketStartMs, provider, { statuses: true });

        try {
            const [rollupData, statusData, secondData] = await Promise.all([
                redis.hgetall(rollupKey),
                redis.hgetall(statusKey),
                redis.hgetall(secondsKey),
            ]);

            const total = Number(rollupData.total ?? 0);
            if (total <= 0) {
                await redis.zrem(PENDING_ROLLUPS_KEY, member);
                continue;
            }

            const errors = Number(rollupData.errors ?? 0);
            const durationMsTotal = Number(rollupData.durationMsTotal ?? 0);
            const maxSecondBurst = Math.max(0, ...Object.values(secondData).map(Number));
            const statusCounts = Object.fromEntries(Object.entries(statusData).map(([k, v]) => [k, Number(v)]));

            await getDbClient()
                .insert(apiCallRollup)
                .values({
                    total,
                    errors,
                    provider,
                    statusCounts,
                    bucketStartMs,
                    maxSecondBurst,
                    durationMsTotal,
                    bucketStart: new Date(bucketStartMs).toISOString(),
                })
                .onConflictDoUpdate({
                    target: [apiCallRollup.bucketStartMs, apiCallRollup.provider],
                    set: {
                        total,
                        errors,
                        statusCounts,
                        maxSecondBurst,
                        durationMsTotal,
                    },
                });

            await redis
                .pipeline()
                .del(rollupKey)
                .del(statusKey)
                .del(secondsKey)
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
