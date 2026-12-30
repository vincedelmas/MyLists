import type {Status} from "@/shared/utils/enums";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {getImageUrl} from "@/server/core/images/image-url";
import type {MediaBrowseFilters} from "@/shared/schemas/media-filters.schema";
import {getMediaDefinition} from "@/shared/media-definitions/definition.registry";
import {MEDIA_SORT_DEFINITIONS} from "@/shared/media-definitions/base/media-sorting";
import {createMediaSortOrder} from "@/server/domain/media/base/media-sorting.reads";
import {getMediaCommonFilterConditions, getMediaScopedFilterConditions} from "@/server/domain/media/base/media-filters.reads";
import type {AnyServerMediaDefinition} from "@/server/domain/media/base/media.definition";
import {and, asc, eq, isNotNull, isNull, type SQL, sql} from "drizzle-orm";


export const createMediaBrowseQueryParts = (definition: AnyServerMediaDefinition, filters: MediaBrowseFilters, viewerId?: number) => {
    const { tables: { mediaTable, listTable }, expressions } = definition.persistence;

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
        ...getMediaCommonFilterConditions(definition.persistence, filters, viewerId),
        ...getMediaScopedFilterConditions(definition.persistence, filters.mediaFilters?.[definition.identity.mediaType], viewerId),
    ];

    if (filters.library !== undefined) {
        conditions.push(filters.library === "in" ? isNotNull(listTable.userId) : isNull(listTable.userId));
    }

    const sortOrder = sortKey
        ? createMediaSortOrder(sortKey, definition.persistence.sortColumns)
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
            mediaName: expressions.joinedTitle,
            releaseDate: expressions.joinedReleaseDate,
        },

        orderBy(defaultOrder: SQL[]) {
            return [
                ...(sortOrder ? [sortOrder] : defaultOrder),
                sql`${expressions.joinedTitle} COLLATE NOCASE ASC`,
                asc(mediaTable.id),
            ];
        },
    };
};
