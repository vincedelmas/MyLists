import {db} from "@/server/database/db";
import {logger} from "@/server/core/logger";
import {closeRedisConnection} from "@/server/core/cache/redis-client";
import {installProcessErrorHandlers} from "@/server/core/process-errors";
import {createServerEntry, createStartHandler, defaultStreamHandler} from "@tanstack/react-start/server";


export default {
    ...createServerEntry({ fetch: createStartHandler(defaultStreamHandler) }),
    logger,
    installProcessErrorHandlers,
    // Keep cleanup in app bundle so it closes instances used by requests
    async closeResources() {
        try {
            await closeRedisConnection();
        }
        finally {
            db.$client.close();
        }
    },
};
