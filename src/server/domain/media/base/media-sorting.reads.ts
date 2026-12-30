import {sql, type SQLWrapper} from "drizzle-orm";
import type {BaseMediaTables, MediaSqlExpressions} from "@/server/domain/media/base/media.definition";
import {MEDIA_SORT_DEFINITIONS, type MediaSortField, type MediaSortKey} from "@/shared/media-definitions/base/media-sorting";


export type CommonMediaSortField = "title" | "rating" | "addedAt" | "lastUpdated" | "releaseDate";


export type MediaSortColumns = Record<CommonMediaSortField, SQLWrapper>
    & Partial<Record<Exclude<MediaSortField, CommonMediaSortField>, SQLWrapper>>;


export const getCommonMediaSortColumns = (
    { listTable }: Pick<BaseMediaTables, "listTable">,
    expressions: Pick<MediaSqlExpressions, "joinedTitle" | "joinedReleaseDate">,
) => {
    return {
        rating: listTable.rating,
        title: sql`${expressions.joinedTitle} COLLATE NOCASE`,
        addedAt: sql`JULIANDAY(${listTable.addedAt})`,
        lastUpdated: sql`JULIANDAY(${listTable.lastUpdated})`,
        releaseDate: sql`JULIANDAY(${expressions.joinedReleaseDate})`,
    };
};


export const createMediaSortOrder = <TKey extends MediaSortKey>(
    key: TKey,
    columns: Pick<MediaSortColumns, typeof MEDIA_SORT_DEFINITIONS[TKey]["field"]> & Partial<MediaSortColumns>,
) => {
    const sort = MEDIA_SORT_DEFINITIONS[key];
    const direction = sort.direction === "asc" ? sql`ASC` : sql`DESC`;

    return sql`${columns[sort.field]!} ${direction} NULLS LAST`;
};
