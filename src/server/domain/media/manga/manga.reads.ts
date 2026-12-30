import {and, eq, getTableColumns, gte, inArray, isNull, lte, or, sql} from "drizzle-orm";
import {getDbClient} from "@/server/database/async-storage";
import {AddedMediaDetails} from "@/shared/types/media-common.types";
import {Manga} from "@/server/domain/media/manga/manga.types";
import {createMediaReads} from "@/server/domain/media/base/media.reads";
import {manga, mangaAuthors, mangaGenre} from "@/server/database/schema";
import {namedRelationArray} from "@/server/domain/media/base/media-relations.reads";
import {mangaServerDefinition, MangaServerDefinition} from "@/server/domain/media/manga/manga.definition";


export function createMangaReads(definition: MangaServerDefinition = mangaServerDefinition) {
    const { ingestion, attribution } = definition;

    function getMediaIdsToBeRefreshed() {
        const staleAfter = `-${ingestion.refresh.staleAfterDays} days`;
        const activeProdStatuses = [...ingestion.refresh.activeProdStatuses];

        const results = getDbClient()
            .select({ apiId: manga.apiId })
            .from(manga)
            .where(and(
                eq(manga.lockStatus, false),
                lte(manga.lastApiUpdate, sql`datetime('now', ${staleAfter})`),
                or(
                    isNull(manga.releaseDate),
                    gte(manga.releaseDate, sql`date('now')`),
                    inArray(manga.prodStatus, activeProdStatuses),
                ),
            ))
            .all();

        return results.map((r) => r.apiId);
    }

    function findAllAssociatedDetails(mediaId: number) {
        const details = getDbClient()
            .select({
                ...getTableColumns(manga),
                genres: namedRelationArray(mangaGenre, manga.id),
                authors: namedRelationArray(mangaAuthors, manga.id),
            }).from(manga)
            .where(eq(manga.id, mediaId))
            .get();

        if (!details) return;

        const result: Manga & AddedMediaDetails = {
            ...details,
            providerData: {
                name: attribution.name,
                url: `${attribution.mediaUrl}${details.apiId}`,
            },
        };

        return result;
    }

    const baseReads = createMediaReads(definition, { findAllAssociatedDetails });

    return {
        ...baseReads,
        getMediaIdsToBeRefreshed,
        findAllAssociatedDetails,
    };
}


export type MangaReads = ReturnType<typeof createMangaReads>;
