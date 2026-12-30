import type {MediaType} from "@/shared/utils/enums";
import {mediaRefreshLog} from "@/server/database/schema";
import {getDbClient} from "@/server/database/async-storage";


export const logMediaRefresh = (userId: number, mediaType: MediaType, apiId: string | number) => {
    getDbClient()
        .insert(mediaRefreshLog)
        .values({ userId, mediaType, apiId: String(apiId) })
        .run();
};
