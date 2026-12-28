import {inArray} from "drizzle-orm";
import {MediaType} from "@/shared/utils/enums";
import {getDbClient} from "@/server/database/async-storage";
import {getServerMediaDefinition} from "@/server/media-definitions/definition.registry";
import {reconcileBookCurationOnBookRemoval} from "@/server/domain/maintenance/book-curation-reconciliation";


export const removeMediaByIds = (mediaType: MediaType, mediaIds: number[]) => {
    if (mediaIds.length === 0) return;

    const { mediaTable } = getServerMediaDefinition(mediaType).persistence.tables;

    if (mediaType === MediaType.BOOKS) {
        reconcileBookCurationOnBookRemoval(mediaIds);
    }

    getDbClient()
        .delete(mediaTable)
        .where(inArray(mediaTable.id, mediaIds))
        .run();
};
