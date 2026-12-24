import {createServerFn} from "@tanstack/react-start";
import {hallOfFameSearchSchema} from "@/shared/schemas/stats.schema";
import {getContainer} from "@/server/core/container";
import {publicAuthMiddleware} from "@/server/middlewares/authentication";


export const getHallOfFame = createServerFn({ method: "GET" })
    .middleware([publicAuthMiddleware])
    .validator(hallOfFameSearchSchema)
    .handler(async ({ data, context: { currentUser } }) => {
        const statsService = await getContainer().then((c) => c.services.stats);
        return statsService.userHallOfFameData(data, currentUser?.id);
    });
