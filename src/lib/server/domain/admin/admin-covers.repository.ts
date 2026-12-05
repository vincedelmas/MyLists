import {MediaType} from "@/lib/utils/enums";
import {paginate} from "@/lib/server/database/pagination";
import {booksAuthors} from "@/lib/server/database/schema";
import {getDbClient} from "@/lib/server/database/async-storage";
import {and, asc, count, eq, inArray, like, sql} from "drizzle-orm";
import type {AdminMissingCoversSearch} from "@/lib/schemas/admin.schema";
import {ALL_MEDIA_TYPES} from "@/lib/media-definitions/definition.registry";
import {getServerMediaDefinition} from "@/lib/media-definitions/definition.registry.server";


export class AdminCoversRepository {
    static async getMissingCovers({ mediaType, search, ...pagination }: AdminMissingCoversSearch) {
        const db = getDbClient();
        const mediaTypes = mediaType ? [mediaType] : ALL_MEDIA_TYPES;

        const queries = mediaTypes.map(mt => {
            const { mediaTable } = getServerMediaDefinition(mt).repository.tables;

            return db
                .select({
                    name: mediaTable.name,
                    mediaId: mediaTable.id,
                    releaseDate: mediaTable.releaseDate,
                    mediaType: sql<MediaType>`${mt}`.as("media_type"),
                }).from(mediaTable)
                .where(and(
                    eq(mediaTable.imageCover, "default.jpg"),
                    search ? like(mediaTable.name, `%${search}%`) : undefined,
                )).$dynamic();
        });

        const [firstQuery, ...otherQueries] = queries;

        for (const query of otherQueries) {
            void firstQuery.unionAll(query);
        }

        const missing = firstQuery.as("missing_covers");

        return paginate({
            ...pagination,
            getTotal: () => db
                .select({ total: count() })
                .from(missing)
                .get()!.total,
            getItems: async ({ limit, offset }) => {
                const items = db
                    .select()
                    .from(missing)
                    .orderBy(sql`${missing.name} collate nocase`, asc(missing.mediaType), asc(missing.mediaId))
                    .limit(limit)
                    .offset(offset)
                    .all();

                const authorsByBookId = new Map<number, string | null>();
                const bookIds = items.filter((item) => item.mediaType === MediaType.BOOKS).map((item) => item.mediaId);

                if (bookIds.length > 0) {
                    const authorRows = db
                        .select({
                            mediaId: booksAuthors.mediaId,
                            names: sql<string | null>`group_concat(${booksAuthors.name}, ', ')`,
                        }).from(booksAuthors)
                        .where(inArray(booksAuthors.mediaId, bookIds))
                        .groupBy(booksAuthors.mediaId)
                        .all();

                    for (const row of authorRows) {
                        authorsByBookId.set(row.mediaId, row.names);
                    }
                }

                return items.map((item) => ({
                    name: item.name,
                    mediaId: item.mediaId,
                    mediaType: item.mediaType,
                    releaseDate: item.releaseDate,
                    authors: item.mediaType === MediaType.BOOKS ? (authorsByBookId.get(item.mediaId) ?? null) : null,
                }));
            },
        });
    }

    static hasMissingCover(mediaType: MediaType, mediaId: number) {
        const { mediaTable } = getServerMediaDefinition(mediaType).repository.tables;

        return !!getDbClient()
            .select({ id: mediaTable.id })
            .from(mediaTable)
            .where(and(eq(mediaTable.id, mediaId), eq(mediaTable.imageCover, "default.jpg")))
            .get();
    }

    static updateMissingCover(mediaType: MediaType, mediaId: number, imageCover: string) {
        const { mediaTable } = getServerMediaDefinition(mediaType).repository.tables;

        return getDbClient()
            .update(mediaTable)
            .set({ imageCover })
            .where(and(eq(mediaTable.id, mediaId), eq(mediaTable.imageCover, "default.jpg")))
            .returning({ id: mediaTable.id })
            .get();
    }
}
