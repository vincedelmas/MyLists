import {MediaType} from "@/lib/utils/enums";
import {booksAuthors} from "@/lib/server/database/schema";
import {paginate} from "@/lib/server/database/pagination";
import {and, asc, count, eq, like, sql} from "drizzle-orm";
import {getDbClient} from "@/lib/server/database/async-storage";
import type {AdminMissingCoversSearch} from "@/lib/schemas/admin.schema";
import {ALL_MEDIA_TYPES} from "@/lib/media-definitions/definition.registry";
import {getServerMediaDefinition} from "@/lib/media-definitions/definition.registry.server";


export class MissingCoversRepository {
    static async getMissingCovers({ mediaType, search, ...pagination }: AdminMissingCoversSearch) {
        const db = getDbClient();
        const mediaTypes = mediaType ? [mediaType] : ALL_MEDIA_TYPES;

        const queries = mediaTypes.map(mt => {
            const { mediaTable } = getServerMediaDefinition(mt).repository.tables;

            const authors = mt === MediaType.BOOKS
                ? sql<string | null>`(${db
                    .select({ names: sql<string>`group_concat(${booksAuthors.name}, ', ')` })
                    .from(booksAuthors)
                    .where(eq(booksAuthors.mediaId, mediaTable.id))})`
                : sql<string | null>`null`;

            return db
                .select({
                    name: mediaTable.name,
                    mediaId: mediaTable.id,
                    authors: authors.as("authors"),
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
            getItems: async ({ limit, offset }) => db
                .select()
                .from(missing)
                .orderBy(sql`${missing.name} collate nocase`, asc(missing.mediaType), asc(missing.mediaId))
                .limit(limit)
                .offset(offset)
                .all(),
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
