import {getImageUrl} from "@/lib/server/core/images/image-url";
import type {getDbClient} from "@/lib/server/database/async-storage";
import type {SQLiteColumn, SQLiteInsertValue, SQLiteTable} from "drizzle-orm/sqlite-core";
import type {AddedMediaDetails, CoverType, IdNamePair} from "@/lib/types/media-common.types";
import {eq, getColumnTable, type GetColumnData, type InferInsertModel, type SQL, sql} from "drizzle-orm";


type MediaRelationTable = SQLiteTable & { mediaId: SQLiteColumn };


// Aggregate each relation separately so unrelated child tables never multiply rows
export const mediaRelationArray = <TFields extends Record<string, SQLiteColumn>>(
    table: MediaRelationTable,
    mediaId: SQLiteColumn,
    fields: TFields,
    orderBy: SQLiteColumn,
) => {
    const entries = Object.entries(fields).flatMap(([key, column]) => [sql`${key}`, sql`${column}`]);

    // Drizzle strips col qualifiers in single-table selections, keep outer ref explicit
    return sql`(
        SELECT json_group_array(json_object(${sql.join(entries, sql`, `)}) ORDER BY ${orderBy})
        FROM ${table}
        WHERE ${table.mediaId} = ${getColumnTable(mediaId)}.${sql.identifier(mediaId.name)}
    )`.mapWith((value): { [K in keyof TFields]: GetColumnData<TFields[K]> }[] => JSON.parse(String(value)));
};


export const namedRelationArray = (
    table: MediaRelationTable & { id: SQLiteColumn; name: SQLiteColumn },
    mediaId: SQLiteColumn,
): SQL<IdNamePair[]> => mediaRelationArray(table, mediaId, { id: table.id, name: table.name }, table.id) as SQL<IdNamePair[]>;


export const mediaCollectionArray = (
    mediaTable: SQLiteTable & { id: SQLiteColumn; collectionId: SQLiteColumn },
    coverDirectory: CoverType,
) => {
    return sql`
        CASE
            WHEN ${mediaTable.collectionId} IS NULL
            THEN json_array()
            ELSE (
                SELECT COALESCE(json_group_array(json_object(
                    'mediaId', x.id,
                    'mediaName', x.name,
                    'mediaCover', x.image_cover,
                    'releaseDate', x.release_date
                )), json_array())
                FROM (
                    SELECT m2.id, m2.name, m2.image_cover, m2.release_date
                    FROM ${mediaTable} m2
                    WHERE m2.collection_id = ${mediaTable}.collection_id AND m2.id != ${mediaTable}.id
                    ORDER BY m2.release_date ASC, m2.id ASC
                ) AS x
            )
        END
    `.mapWith((value): NonNullable<AddedMediaDetails["collection"]> =>
        (JSON.parse(String(value)) as NonNullable<AddedMediaDetails["collection"]>).map((item) => ({
            ...item,
            mediaCover: getImageUrl(coverDirectory, item.mediaCover),
        })),
    );
};


export const insertMediaRelations = <TTable extends MediaRelationTable>(
    tx: ReturnType<typeof getDbClient>,
    table: TTable,
    mediaId: number,
    rows: readonly Omit<InferInsertModel<TTable>, "id" | "mediaId">[] | null | undefined,
) => {
    if (!rows?.length) return;
    tx.insert(table)
        .values(rows.map((row) => ({ mediaId, ...row })) as SQLiteInsertValue<TTable>[])
        .onConflictDoNothing()
        .run();
};


export const replaceMediaRelations = <TTable extends MediaRelationTable>(
    tx: ReturnType<typeof getDbClient>,
    table: TTable,
    mediaId: number,
    rows: readonly Omit<InferInsertModel<TTable>, "id" | "mediaId">[] | null | undefined,
) => {
    if (!Array.isArray(rows)) return;
    tx.delete(table).where(eq(table.mediaId, mediaId)).run();
    insertMediaRelations(tx, table, mediaId, rows);
};
