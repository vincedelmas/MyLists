import {and, eq} from "drizzle-orm";
import type {MediaType} from "@/shared/utils/enums";
import {getDbClient} from "@/server/database/async-storage";
import {getMediaModule} from "@/server/domain/media/media.registries";


export const updateMissingCover = (mediaType: MediaType, mediaId: number, imageCover: string) => {
    const { mediaTable } = getMediaModule(mediaType).definition.persistence.tables;

    return getDbClient()
        .update(mediaTable)
        .set({ imageCover })
        .where(and(eq(mediaTable.id, mediaId), eq(mediaTable.imageCover, "default.jpg")))
        .returning({ id: mediaTable.id })
        .get();
};
