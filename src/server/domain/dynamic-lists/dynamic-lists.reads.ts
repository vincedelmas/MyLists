import {MediaType} from "@/shared/utils/enums";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {getImageUrl} from "@/server/core/images/image-url";
import {getDbClient} from "@/server/database/async-storage";
import {and, asc, desc, eq, inArray, isNotNull, sql, type SQL} from "drizzle-orm";
import {getMediaSortOptions} from "@/shared/utils/media/sorting";
import {dynamicLists, user} from "@/server/database/schema";
import * as accountReads from "@/server/domain/account/account.reads";
import {assertDynamicListTagsOwned} from "./dynamic-list-tags";
import {createDynamicListSources} from "./dynamic-list-sources";
import type {MediaListDataByType} from "@/server/domain/media/media-list.types";
import {getMediaListSelection} from "@/server/domain/media/base/media-list.reads";
import {MEDIA_SORT_DEFINITIONS} from "@/shared/media-definitions/base/media-sorting";
import {getMediaModule} from "@/server/domain/media/media.registries";
import type {DynamicListRuntimeFilters, DynamicListSpec} from "@/shared/schemas/dynamic-lists.schema";
import {ALL_MEDIA_TYPES, type MediaMetadataFilterKey} from "@/shared/media-definitions/definition.registry";
import {collectStaticMediaFilterOptions, searchMediaMetadataFilterOptions} from "@/server/domain/media/base/media-filters.reads";


const viewSelection = {
    id: dynamicLists.id,
    spec: dynamicLists.spec,
    createdAt: dynamicLists.createdAt,
    updatedAt: dynamicLists.updatedAt,
    profilePosition: dynamicLists.profilePosition,
};


export const getOwner = (id: number) => {
    const owner = getDbClient()
        .select({
            id: user.id,
            username: user.name,
            privacy: user.privacy,
        })
        .from(dynamicLists)
        .innerJoin(user, eq(user.id, dynamicLists.userId))
        .where(eq(dynamicLists.id, id))
        .get();

    if (!owner) {
        throw rpcErrors.BAD_REQUEST({ message: "Dynamic list not found." });
    }

    return {
        ...owner,
        activeMediaTypes: accountReads.getActiveMediaTypes(owner.id),
    };
};


export const getAll = (userId: number) => {
    return getDbClient()
        .select(viewSelection)
        .from(dynamicLists)
        .where(eq(dynamicLists.userId, userId))
        .orderBy(desc(dynamicLists.createdAt), desc(dynamicLists.id))
        .all();
};


export const get = (userId: number, id: number) => {
    const view = getDbClient()
        .select(viewSelection)
        .from(dynamicLists)
        .where(and(eq(dynamicLists.userId, userId), eq(dynamicLists.id, id)))
        .get();

    if (!view) {
        throw rpcErrors.BAD_REQUEST({ message: "Dynamic list not found." });
    }

    return view;
};


export const redactInactiveDynamicListSpec = (spec: DynamicListSpec, activeMediaTypes: readonly MediaType[]): DynamicListSpec => {
    const activeSet = new Set(activeMediaTypes);
    const rawMediaFilters = spec.filters.mediaFilters;

    const activeMediaFilters = rawMediaFilters
        ? Object.fromEntries(
            Object.entries(rawMediaFilters).filter(([type]) => activeSet.has(type as MediaType)),
        ) as DynamicListSpec["filters"]["mediaFilters"]
        : undefined;

    return {
        ...spec,
        mediaTypes: spec.mediaTypes === "all" ? "all" : spec.mediaTypes.filter((type) => activeSet.has(type)),
        filters: {
            ...spec.filters,
            mediaFilters: activeMediaFilters && Object.keys(activeMediaFilters).length > 0 ? activeMediaFilters : undefined,
        },
    };
};


export const getPinned = (userId: number) => {
    return getDbClient()
        .select(viewSelection)
        .from(dynamicLists)
        .where(and(eq(dynamicLists.userId, userId), isNotNull(dynamicLists.profilePosition)))
        .orderBy(asc(dynamicLists.profilePosition))
        .all();
};


type DynamicListListItem = MediaListDataByType[MediaType]["items"][number];


type DynamicListItem = DynamicListListItem & {
    mediaType: MediaType;
};


type DynamicListQueryOptions = {
    page?: number;
    viewerId?: number;
    filters?: DynamicListRuntimeFilters;
};


const getAvailableDynamicListMediaTypes = (sources: readonly { mediaType: MediaType; baseQuery: SQL }[]) => {
    if (sources.length === 0) return [];
    return getDbClient().all<{ mediaType: MediaType }>(sql`
        ${sql.join(sources.map(source => sql`
            SELECT ${source.mediaType} AS "mediaType"
            WHERE EXISTS (${source.baseQuery})
        `), sql` UNION ALL `)}
    `).map(row => row.mediaType);
};


const getDynamicListResultPage = (userId: number, spec: DynamicListSpec, {
    page = 1,
    viewerId,
    perPage = 24,
    filters: runtimeFilters,
}: DynamicListQueryOptions & { perPage?: number } = {}) => {
    const browseFilters = runtimeFilters ?? {};

    const mediaTypes = spec.mediaTypes === "all"
        ? ALL_MEDIA_TYPES
        : ALL_MEDIA_TYPES.filter(type => spec.mediaTypes.includes(type));

    assertDynamicListTagsOwned(userId, [spec]);

    const sources = createDynamicListSources(userId, spec, {
        now: new Date(), viewerId, filters: runtimeFilters,
    });

    let sortKey = browseFilters.sorting && browseFilters.sorting !== "default" ? browseFilters.sorting : undefined;

    const db = getDbClient();
    const availableMediaTypes = getAvailableDynamicListMediaTypes(sources);

    const sortMediaTypes = browseFilters.mediaType && mediaTypes.includes(browseFilters.mediaType)
        ? [browseFilters.mediaType]
        : availableMediaTypes.length ? availableMediaTypes : mediaTypes;

    if (sortKey && !getMediaSortOptions(sortMediaTypes, true).some(opt => opt.value === sortKey)) {
        sortKey = undefined;
    }

    const availableTypeSet = new Set(availableMediaTypes);
    const activeSources = sources.filter(source => availableTypeSet.has(source.mediaType)
        && (!browseFilters.mediaType || source.mediaType === browseFilters.mediaType));

    const sort = sortKey ? MEDIA_SORT_DEFINITIONS[sortKey] : spec.sort;
    const direction = sort.direction === "asc" ? sql`ASC` : sql`DESC`;

    let total = 0;
    let rows: { mediaType: MediaType; mediaId: number }[] = [];

    if (activeSources.length > 0) {
        const union = sql.join(activeSources.map(source => sql`
            SELECT ${source.selection}, ${source.sortColumns[sort.field] ?? sql`NULL`} AS "sortValue"
            ${source.from}
        `), sql` UNION ALL `);

        [{ total }] = db.all<{ total: number }>(sql`
            SELECT SUM("total") AS "total"
            FROM (${sql.join(activeSources.map(source => sql`SELECT COUNT(*) AS "total" ${source.from}`), sql` UNION ALL `)})
        `);

        rows = db.all<{ mediaType: MediaType; mediaId: number }>(sql`
            SELECT "mediaType", "mediaId"
            FROM (${union})
            ORDER BY "sortValue" ${direction} NULLS LAST, "title" COLLATE NOCASE ASC, "mediaType" ASC, "mediaId" ASC
            LIMIT ${perPage} OFFSET ${(page - 1) * perPage}`);
    }

    return {
        page,
        total,
        perPage,
        items: rows,
        mediaTypes: availableMediaTypes,
        pages: Math.ceil(total / perPage),
        sorting: sortKey ?? ("default" as const),
    };
};


export const getFilterOptions = (userId: number, spec: DynamicListSpec) => {
    const sources = createDynamicListSources(userId, spec, { now: new Date() });
    const availableTypeSet = new Set(getAvailableDynamicListMediaTypes(sources));

    return collectStaticMediaFilterOptions({
        userId,
        includeActivityYears: true,
        sources: sources.map(source => ({
            mediaType: source.mediaType,
            definition: source.definition,
            mediaIds: source.baseMediaIds,
            empty: !availableTypeSet.has(source.mediaType),
        })),
    });
};


export const searchFilters = (
    userId: number,
    spec: DynamicListSpec,
    { mediaType, field, query }: { mediaType: MediaType; field: MediaMetadataFilterKey; query: string },
) => {
    const sources = createDynamicListSources(userId, spec, { now: new Date() });
    const source = sources.find(item => item.mediaType === mediaType);
    if (!source) return [];

    return searchMediaMetadataFilterOptions(source.definition, { mediaIds: source.baseMediaIds, userId }, field, query);
};


export const getResults = (userId: number, spec: DynamicListSpec, options: DynamicListQueryOptions = {}) => {
    const db = getDbClient();
    const results = getDynamicListResultPage(userId, spec, options);

    const rows = results.items;
    const listItems = new Map<string, DynamicListItem>();

    for (const mediaType of new Set(rows.map(row => row.mediaType))) {
        const definition = getMediaModule(mediaType).definition;
        const { listTable, mediaTable } = definition.persistence.tables;

        const mediaIds = rows.filter(row => row.mediaType === mediaType).map(row => row.mediaId);

        // Reuse each media's list projection so progress and rating presentation stay identical
        const selected = db.select(getMediaListSelection(definition.persistence))
            .from(listTable)
            .innerJoin(user, eq(listTable.userId, user.id))
            .innerJoin(mediaTable, eq(listTable.mediaId, mediaTable.id))
            .where(and(eq(listTable.userId, userId), inArray(listTable.mediaId, mediaIds)))
            .all();

        for (const { customCover, ...item } of selected) {
            listItems.set(`${mediaType}-${item.mediaId}`, {
                ...item,
                mediaType,
                imageCover: getImageUrl(definition.identity.coverDirectory, customCover ?? item.imageCover),
            } as unknown as DynamicListItem);
        }
    }

    const items: DynamicListItem[] = rows.map(row => listItems.get(`${row.mediaType}-${row.mediaId}`)!);

    return { ...results, items };
};


type DynamicListSummary = {
    total: number;
    mediaTypes: MediaType[];
    covers: { mediaType: MediaType; mediaId: number; title: string; imageCover: string }[];
};


export const getSummaries = (userId: number, views: { id: number; spec: DynamicListSpec }[], { includeCovers = true } = {}) => {
    const summaries = new Map<number, DynamicListSummary>();
    assertDynamicListTagsOwned(userId, views.map(view => view.spec));
    const db = getDbClient();
    const now = new Date();

    // Bound compound SELECTs and parameters even when filtering a large directory of views.
    for (let offset = 0; offset < views.length; offset += 8) {
        const batch = views.slice(offset, offset + 8).map(view => ({
            ...view, sources: createDynamicListSources(userId, view.spec, { now }),
        }));

        for (const view of batch) {
            summaries.set(view.id, { total: 0, mediaTypes: [], covers: [] });
        }

        const counts = db.all<{ viewId: number; mediaType: MediaType; total: number }>(sql`
            ${sql.join(batch.flatMap(view => view.sources.map(source => sql`
                SELECT ${view.id} AS "viewId", ${source.mediaType} AS "mediaType", COUNT(*) AS "total"
                ${source.from}
            `)), sql` UNION ALL `)}
        `);

        for (const { viewId, mediaType, total } of counts) {
            const summary = summaries.get(viewId)!;
            summary.total += total;
            if (total > 0) summary.mediaTypes.push(mediaType);
        }

        if (includeCovers) {
            const covers = db.all<{ viewId: number; mediaType: MediaType; mediaId: number; title: string; imageCover: string }>(sql`
                ${sql.join(batch.map(view => {
                const sort = view.spec.sort;
                const direction = sort.direction === "asc" ? sql`ASC` : sql`DESC`;
                return sql`
                    SELECT ${view.id} AS "viewId", "mediaType", "mediaId", "title", "imageCover"
                    FROM (
                        ${sql.join(view.sources.map(source => sql`
                            SELECT ${source.selection}, ${source.sortColumns[sort.field] ?? sql`NULL`} AS "sortValue"
                            ${source.from}
                        `), sql` UNION ALL `)}
                        ORDER BY "sortValue" ${direction} NULLS LAST, "title" COLLATE NOCASE ASC, "mediaType" ASC, "mediaId" ASC
                        LIMIT 4
                    )
                `;
            }), sql` UNION ALL `)}
            `);

            for (const { viewId, ...cover } of covers) {
                summaries.get(viewId)!.covers.push({
                    ...cover, imageCover: getImageUrl(getMediaModule(cover.mediaType).definition.identity.coverDirectory, cover.imageCover),
                });
            }
        }
    }

    return summaries;
};


export const getSummary = (userId: number, spec: DynamicListSpec) => {
    return getSummaries(userId, [{ id: 0, spec }]).get(0)!;
};


export const getEditorFilterOptions = (userId: number, selectedTypes: DynamicListSpec["mediaTypes"]) => {
    const mediaTypes = selectedTypes === "all" ? ALL_MEDIA_TYPES : selectedTypes;
    const activeTypes = new Set(accountReads.getActiveMediaTypes(userId));

    return collectStaticMediaFilterOptions({
        userId,
        allUserTags: true,
        includeActivityYears: true,
        sources: mediaTypes.map(mediaType => {
            const definition = getMediaModule(mediaType).definition.persistence;
            const { listTable } = definition.tables;
            return {
                mediaType,
                definition,
                empty: !activeTypes.has(mediaType),
                mediaIds: sql`SELECT ${listTable.mediaId} FROM ${listTable} WHERE ${listTable.userId} = ${userId}`,
            };
        }),
    });
};
