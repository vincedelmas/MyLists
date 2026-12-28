import {MediaType} from "@/shared/utils/enums";
import {getDbClient} from "@/server/database/async-storage";
import {toDateInputValue} from "@/shared/utils/formatting/date";
import {and, eq, gte, isNotNull, notExists} from "drizzle-orm";
import {collectionItems, dailyMediadle} from "@/server/database/schema";
import {getServerMediaDefinition} from "@/server/media-definitions/definition.registry";


export const getCoverFilenames = (mediaType: MediaType) => {
    const { mediaTable } = getServerMediaDefinition(mediaType).persistence.tables;

    const coverFilenames = getDbClient()
        .select({ imageCover: mediaTable.imageCover })
        .from(mediaTable)
        .all();

    return coverFilenames.map(({ imageCover }) => imageCover.split("/").pop() as string);
};


export const getCustomCoverFilenames = (mediaType: MediaType) => {
    const { listTable } = getServerMediaDefinition(mediaType).persistence.tables;

    const coverFilenames = getDbClient()
        .select({ customCover: listTable.customCover })
        .from(listTable)
        .where(isNotNull(listTable.customCover))
        .all();

    return coverFilenames
        .map(({ customCover }) => customCover?.split("/").pop() as string | undefined)
        .filter((cover): cover is string => !!cover);
};


export const getOrphanedMediaIds = (mediaType: MediaType) => {
    const { mediaTable, listTable } = getServerMediaDefinition(mediaType).persistence.tables;

    const tx = getDbClient();
    const today = toDateInputValue(new Date(), { timeZone: "utc" });

    const mediaToDelete = tx
        .select({ id: mediaTable.id })
        .from(mediaTable)
        .where(and(
            notExists(tx.select()
                .from(listTable)
                .where(eq(listTable.mediaId, mediaTable.id))
            ),
            notExists(tx.select()
                .from(collectionItems)
                .where(and(eq(collectionItems.mediaId, mediaTable.id), eq(collectionItems.mediaType, mediaType)))
            ),
            notExists(tx.select()
                .from(dailyMediadle)
                .where(and(
                    eq(dailyMediadle.mediaId, mediaTable.id),
                    eq(dailyMediadle.mediaType, mediaType),
                    gte(dailyMediadle.date, today),
                ))
            ),
        ))
        .all();

    return mediaToDelete.map((media) => media.id);
};
