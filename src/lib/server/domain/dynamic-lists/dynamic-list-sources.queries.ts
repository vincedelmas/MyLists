import {eq, inArray, notInArray, sql} from "drizzle-orm";
import {FormattedError} from "@/lib/utils/error-classes";
import {getDbClient} from "@/lib/server/database/async-storage";
import {userMediaSettings} from "@/lib/server/database/schema";
import {ALL_MEDIA_TYPES} from "@/lib/media-definitions/definition.registry";
import {getServerMediaDefinition} from "@/lib/media-definitions/definition.registry.server";
import type {DynamicListRuntimeFilters, DynamicListSpec} from "@/lib/schemas/dynamic-lists.schema";
import {getMediaCommonFilterConditions, getMediaScopedFilterConditions} from "@/lib/server/domain/media/base/media-filters.queries";


export const createDynamicListSources = (userId: number, spec: DynamicListSpec, tagNames: Record<number, string>, {
    now = new Date(), viewerId, filters: runtimeFilters,
}: { now?: Date; viewerId?: number; filters?: DynamicListRuntimeFilters } = {}) => {
    const { filters } = spec;
    const browseFilters = runtimeFilters ?? {};

    const mediaTypes = spec.mediaTypes === "all" ? ALL_MEDIA_TYPES : spec.mediaTypes;
    const cutoffs: Partial<Record<"addedBefore" | "addedWithin" | "updatedBefore", string>> = {};

    if (browseFilters.hideCommon && viewerId === undefined) {
        throw new FormattedError("Sign in to hide media in your own list.");
    }

    for (const filter of ["addedBefore", "addedWithin", "updatedBefore"] as const) {
        const relativeAge = filters[filter];
        if (!relativeAge) continue;

        const date = new Date(now);
        const day = date.getUTCDate();

        date.setUTCDate(1);
        date.setUTCMonth(date.getUTCMonth() - relativeAge.monthsAgo);

        const monthEnd = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
        date.setUTCDate(Math.min(day, monthEnd));

        cutoffs[filter] = date.toISOString();
    }

    return mediaTypes.map(mediaType => {
        const definition = getServerMediaDefinition(mediaType).repository;
        const { tables: { mediaTable, listTable }, sortColumns } = definition;

        const titleColumn = listTable.customTitle ?? mediaTable.name;
        const releaseDateColumn = listTable.customReleaseDate ?? mediaTable.releaseDate;

        const conditions = [sql`${listTable.userId} = ${userId}`, sql`${userMediaSettings.active} = 1`];
        conditions.push(
            ...getMediaCommonFilterConditions(definition, {
                search: filters.search,
                favorite: filters.favorite,
                comment: filters.hasComment,
                activity: filters.activity,
                minRating: filters.minRating,
                maxRating: filters.maxRating,
                minReleaseYear: filters.minReleaseYear,
                maxReleaseYear: filters.maxReleaseYear,
            }, userId),
            ...getMediaScopedFilterConditions(definition, filters.mediaFilters?.[mediaType], userId),
            ...(filters.genres?.length ? getMediaScopedFilterConditions(definition, { genres: filters.genres }, userId) : []),
        );

        if (filters.statuses) {
            conditions.push(inArray(listTable.status, filters.statuses));
        }

        if (cutoffs.addedBefore) {
            conditions.push(sql`JULIANDAY(${listTable.addedAt}) < JULIANDAY(${cutoffs.addedBefore})`);
        }

        if (cutoffs.addedWithin) {
            conditions.push(sql`JULIANDAY(${listTable.addedAt}) >= JULIANDAY(${cutoffs.addedWithin})`);
        }

        if (cutoffs.updatedBefore) {
            conditions.push(sql`JULIANDAY(${listTable.lastUpdated}) < JULIANDAY(${cutoffs.updatedBefore})`);
        }

        if (filters.rated !== undefined) {
            conditions.push(filters.rated ? sql`${listTable.rating} IS NOT NULL` : sql`${listTable.rating} IS NULL`);
        }

        for (const rule of filters.mediaFilters?.[mediaType]?.tagRules ?? []) {
            conditions.push(...getMediaScopedFilterConditions(definition, {
                tagsMatch: rule.tagsMatch,
                tags: rule.tags?.map(id => tagNames[id]),
                excludeTags: rule.excludeTags?.map(id => tagNames[id]),
            }, userId));
        }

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
            ...getMediaCommonFilterConditions(definition, browseFilters, userId),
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
