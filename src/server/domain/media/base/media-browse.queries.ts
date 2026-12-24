import type {Status} from "@/shared/utils/enums";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {getImageUrl} from "@/server/core/images/image-url";
import type {MediaBrowseFilters} from "@/shared/schemas/media-filters.schema";
import {getMediaDefinition} from "@/shared/media-definitions/definition.registry";
import {MEDIA_SORT_DEFINITIONS} from "@/shared/media-definitions/base/media-sorting";
import {createMediaSortOrder} from "@/server/domain/media/base/media-sorting.queries";
import {getMediaCommonFilterConditions, getMediaScopedFilterConditions} from "@/server/domain/media/base/media-filters.queries";
import type {AnyServerMediaDefinition} from "@/server/media-definitions/media.definition";
import {and, asc, eq, isNotNull, isNull, type SQL, sql} from "drizzle-orm";


export const createMediaBrowseQueryParts = (definition: AnyServerMediaDefinition, filters: MediaBrowseFilters, viewerId?: number) => {
    const { mediaTable, listTable } = definition.repository.tables;

    const sortKey = filters.sorting && filters.sorting !== "default"
        ? filters.sorting
        : undefined;

    const personalSorting = sortKey !== undefined && MEDIA_SORT_DEFINITIONS[sortKey].personal;

    if (viewerId === undefined && (filters.library !== undefined || personalSorting)) {
        throw rpcErrors.BAD_REQUEST({ message: "Sign in to filter or sort by your own list." });
    }

    if (sortKey && !getMediaDefinition(definition.identity.mediaType).sorting.options.includes(sortKey)) {
        throw rpcErrors.BAD_REQUEST({ message: "This sorting is not available for this media type." });
    }

    const conditions: SQL[] = [
        ...getMediaCommonFilterConditions(definition.repository, filters, viewerId),
        ...getMediaScopedFilterConditions(definition.repository, filters.mediaFilters?.[definition.identity.mediaType], viewerId),
    ];

    if (filters.library !== undefined) {
        conditions.push(filters.library === "in" ? isNotNull(listTable.userId) : isNull(listTable.userId));
    }

    const sortOrder = sortKey
        ? createMediaSortOrder(sortKey, definition.repository.sortColumns)
        : undefined;

    return {
        conditions,

        viewerJoin: and(eq(listTable.mediaId, mediaTable.id), viewerId === undefined ? sql`FALSE` : eq(listTable.userId, viewerId)),

        selection: {
            mediaId: sql<number>`${mediaTable.id}`,
            status: sql<Status | null>`${listTable.status}`,
            rating: sql<number | null>`${listTable.rating}`,
            addedAt: sql<string | null>`${listTable.addedAt}`,
            inUserList: isNotNull(listTable.userId).mapWith(Boolean),
            lastUpdated: sql<string | null>`${listTable.lastUpdated}`,
            favorite: sql<boolean | null>`${listTable.favorite}`.mapWith(value => value === null ? null : Boolean(value)),
            imageCover: sql<string>`COALESCE(${listTable.customCover}, ${mediaTable.imageCover})`
                .mapWith(value => getImageUrl(definition.identity.coverDirectory, value)),
            mediaName: listTable.customTitle
                ? sql<string>`COALESCE(${listTable.customTitle}, ${mediaTable.name})`
                : sql<string>`${mediaTable.name}`,
            releaseDate: listTable.customReleaseDate
                ? sql<string | null>`CASE WHEN ${listTable.id} IS NOT NULL THEN ${listTable.customReleaseDate} ELSE ${mediaTable.releaseDate} END`
                : sql<string | null>`${mediaTable.releaseDate}`,
        },

        orderBy(defaultOrder: SQL[]) {
            const titleOrder = listTable.customTitle
                ? sql`COALESCE(${listTable.customTitle}, ${mediaTable.name}) COLLATE NOCASE ASC`
                : sql`${mediaTable.name} COLLATE NOCASE ASC`;

            return [
                ...(sortOrder ? [sortOrder] : defaultOrder),
                titleOrder, asc(mediaTable.id),
            ];
        },
    };
};
