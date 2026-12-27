import {Redis} from "ioredis";
import {serverEnv} from "@/server/env";
import {logger} from "@/server/core/logger";


let redisInstance: Redis | null = null;


export const getRedisConnection = () => {
    if (!redisInstance) {
        redisInstance = new Redis(serverEnv.REDIS_URL, {
            connectTimeout: 5_000,
            commandTimeout: 5_000,
            maxRetriesPerRequest: 1,
        });

        redisInstance.on("ready", () => logger.info("Redis client ready"));
        redisInstance.on("end", () => logger.info("Redis client connection closed"));

        redisInstance.on("error", (err) => logger.error({ err }, "Redis client error"));
        redisInstance.on("reconnecting", () => logger.warn("Redis client reconnecting"));
    }

    return redisInstance;
};


export const closeRedisConnection = async () => {
    if (!redisInstance) return;

    const client = redisInstance;
    redisInstance = null;

    await client.quit().catch(() => client.disconnect());
};
