import {serverEnv} from "@/server/env";
import {lazy} from "@/server/core/lazy";
import {logger} from "@/server/core/logger";
import {getRedisConnection} from "@/server/core/cache/redis-client";


export type CacheManager = ReturnType<typeof setupCacheManager>;


const setupCacheManager = () => {
    const pending = new Map<string, Promise<unknown>>();
    const defaultTtlMs = serverEnv.CACHE_TTL_MIN * 60 * 1000;
    const redis = serverEnv.REDIS_ENABLED ? getRedisConnection() : null;

    const del = async (key: string) => {
        if (!redis) return;
        await redis.del(key);
    };

    const get = async <T>(key: string): Promise<T | undefined> => {
        if (!redis) return undefined;
        const value = await redis.get(key);
        return value !== null ? JSON.parse(value) as T : undefined;
    };

    const set = async (key: string, value: unknown, ttl?: number) => {
        if (!redis) return;

        const serialized = JSON.stringify(value);
        if (serialized === undefined) {
            await redis.del(key);
            return;
        }

        await redis.set(key, serialized, "PX", ttl ?? defaultTtlMs);
    };

    const wrap = async <T>(key: string, fn: () => T | Promise<T>, options?: { ttl?: number }): Promise<T> => {
        const existing = pending.get(key);
        if (existing) return existing as Promise<T>;

        const promise = (async () => {
            const cached = await get<T>(key);
            if (cached !== undefined) return cached;

            const result = await fn();
            await set(key, result, options?.ttl);
            return result;
        })();

        pending.set(key, promise);
        try {
            return await promise;
        }
        finally {
            pending.delete(key);
        }
    };

    logger.info({ storeType: redis ? "Redis" : "Disabled", ttlSeconds: defaultTtlMs / 1000 }, "Cache manager initialized");

    return { get, set, del, wrap };
};


export const getCacheManager = lazy(setupCacheManager);
