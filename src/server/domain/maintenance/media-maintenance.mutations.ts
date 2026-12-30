import {inArray} from "drizzle-orm";
import {MediaType} from "@/shared/utils/enums";
import {getDbClient} from "@/server/database/async-storage";
import {getMediaModule} from "@/server/domain/media/media.registries";


export const removeMediaByIds = (mediaType: MediaType, mediaIds: number[]) => {
    if (mediaIds.length === 0) return;

    const { persistence: { tables: { mediaTable } }, policy } = getMediaModule(mediaType).definition;

    policy.onBeforeCatalogDelete?.(mediaIds);

    getDbClient()
        .delete(mediaTable)
        .where(inArray(mediaTable.id, mediaIds))
        .run();
};
