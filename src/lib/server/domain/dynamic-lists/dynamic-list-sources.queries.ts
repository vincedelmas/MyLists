import {eq, notInArray, sql} from "drizzle-orm";
import {FormattedError} from "@/lib/utils/error-classes";
import {getDbClient} from "@/lib/server/database/async-storage";
import {userMediaSettings} from "@/lib/server/database/schema";
import {assertDynamicListTagsOwned} from "./dynamic-list-tags.queries";
import {ALL_MEDIA_TYPES} from "@/lib/media-definitions/definition.registry";
import {getServerMediaDefinition} from "@/lib/media-definitions/definition.registry.server";
import type {DynamicListRuntimeFilters, DynamicListSpec} from "@/lib/schemas/dynamic-lists.schema";
import {getMediaCommonFilterConditions, getMediaScopedFilterConditions} from "@/lib/server/domain/media/base/media-filters.queries";


export const createDynamicListSources = (userId: number, spec: DynamicListSpec, {
    now, viewerId, filters: runtimeFilters,
}: { now: Date; viewerId?: number; filters?: DynamicListRuntimeFilters }) => {
    const browseFilters = runtimeFilters ?? {};
    const mediaTypes = spec.mediaTypes === "all" ? ALL_MEDIA_TYPES : spec.mediaTypes;

    if (browseFilters.hideCommon && viewerId === undefined) {
        throw new FormattedError("Sign in to hide media in your own list.");
    }

    assertDynamicListTagsOwned(userId, spec);

    return mediaTypes.map(mediaType => {
        const definition = getServerMediaDefinition(mediaType).repository;
        const { tables: { mediaTable, listTable }, sortColumns } = definition;

        const titleColumn = listTable.customTitle ?? mediaTable.name;
        const releaseDateColumn = listTable.customReleaseDate ?? mediaTable.releaseDate;

        const conditions = [
            sql`${listTable.userId} = ${userId}`,
            sql`${userMediaSettings.active} = 1`,
            ...getMediaCommonFilterConditions(definition, spec.filters, userId, now),
            ...getMediaScopedFilterConditions(definition, spec.filters.mediaFilters?.[mediaType], userId),
        ];

        const selection = sql`
            ${titleColumn} AS "title",
            ${mediaType} AS "mediaType",
            ${listTable.mediaId} AS "mediaId",
            ${releaseDateColumn} AS "releaseDate",
            COALESCE(${listTable.customCover}, ${mediaTable.imageCover}) AS "imageCover"`;

        const from = sql`FROM ${listTable}
            INNER JOIN ${mediaTable} ON ${mediaTable.id} = ${listTable.mediaId}
            INNER JOIN ${userMediaSettings} ON ${userMediaSettings.userId} = ${listTable.userId}
                AND ${userMediaSettings.mediaType} = ${mediaType}
            WHERE ${sql.join(conditions, sql` AND `)}`;

        const baseQuery = sql`SELECT ${selection} ${from}`;
        const baseMediaIds = sql`SELECT "mediaId" FROM (${baseQuery})`;

        const browseConditions = [
            ...getMediaCommonFilterConditions(definition, browseFilters, userId, now),
            ...getMediaScopedFilterConditions(definition, browseFilters.mediaFilters?.[mediaType], userId),
        ];

        if (browseFilters.hideCommon && viewerId !== userId) {
            browseConditions.push(notInArray(listTable.mediaId, getDbClient()
                .select({ mediaId: listTable.mediaId }).from(listTable).where(eq(listTable.userId, viewerId!))));
        }

        return {
            mediaType,
            selection,
            baseQuery,
            definition,
            sortColumns,
            baseMediaIds,
            from: browseConditions.length
                ? sql`${from} AND ${sql.join(browseConditions, sql` AND `)}`
                : from,
        };
    });
};
