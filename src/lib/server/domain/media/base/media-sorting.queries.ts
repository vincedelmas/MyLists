import {sql, type SQLWrapper} from "drizzle-orm";
import type {BaseMediaTables} from "@/lib/media-definitions/base/media.definition.server";
import {MEDIA_SORT_DEFINITIONS, type MediaSortField, type MediaSortKey} from "@/lib/media-definitions/base/media-sorting";


type CommonMediaSortField = "title" | "rating" | "addedAt" | "lastUpdated" | "releaseDate";


export type MediaSortColumns = Record<CommonMediaSortField, SQLWrapper>
    & Partial<Record<Exclude<MediaSortField, CommonMediaSortField>, SQLWrapper>>;


export const getCommonMediaSortColumns = ({ mediaTable, listTable }: Pick<BaseMediaTables, "mediaTable" | "listTable">) => {
    return {
        rating: listTable.rating,
        title: sql`${mediaTable.name} COLLATE NOCASE`,
        addedAt: sql`JULIANDAY(${listTable.addedAt})`,
        lastUpdated: sql`JULIANDAY(${listTable.lastUpdated})`,
        releaseDate: sql`JULIANDAY(${mediaTable.releaseDate})`,
    };
}


export const createMediaSortOrder = <TKey extends MediaSortKey>(
    key: TKey,
    columns: Pick<MediaSortColumns, typeof MEDIA_SORT_DEFINITIONS[TKey]["field"]> & Partial<MediaSortColumns>,
) => {
    const sort = MEDIA_SORT_DEFINITIONS[key];
    const direction = sort.direction === "asc" ? sql`ASC` : sql`DESC`;

    return sql`${columns[sort.field]!} ${direction} NULLS LAST`;
};
