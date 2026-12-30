import {serverEnv} from "@/server/env";
import {getRedisConnection} from "@/server/core/cache/redis-client";
import {IRateLimiterRedisOptions, RateLimiterMemory, RateLimiterRedis} from "rate-limiter-flexible";


// Type requires core fields but allows other Redis options
type RateLimiterOptions = Pick<IRateLimiterRedisOptions, "points" | "duration" | "keyPrefix">
    & Partial<Omit<IRateLimiterRedisOptions, "points" | "duration" | "keyPrefix">>;


export const createRateLimiter = (options: RateLimiterOptions) => {
    if (serverEnv.REDIS_ENABLED) {
        return new RateLimiterRedis({ ...options, storeClient: getRedisConnection() });
    }
    return new RateLimiterMemory(options);
};
