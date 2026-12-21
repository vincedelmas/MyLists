import {db} from "@/lib/server/database/db";
import {logger} from "@/lib/server/core/logger";
import {closeRedisConnection} from "@/lib/server/core/redis-client";
import {installProcessErrorHandlers} from "@/lib/server/core/process-errors";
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
