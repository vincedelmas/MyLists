import {notFound} from "@tanstack/react-router";
import {ExportMediaList} from "@/lib/types/media-list.types";
import {UpComingMedia} from "@/lib/types/notifications.types";
import type {MediaInfo} from "@/lib/types/media-common.types";
import {getImageUrl} from "@/lib/server/core/images/image-url";
import {UserMediaWithTags} from "@/lib/types/user-media.types";
import {ProviderSearchResult} from "@/lib/types/provider.types";
import {resolvePagination} from "@/lib/server/database/pagination";
import {MediaCategory, MediaType, Status} from "@/lib/utils/enums";
import type {InferInsertModel, InferSelectModel} from "drizzle-orm";
import {ReleaseCalendarItem} from "@/lib/types/release-calendar.types";
import {ReleaseCalendarRange} from "@/lib/schemas/release-calendar.schema";
import {mediaTags, user, userMediaSettings} from "@/lib/server/database/schema";
import {getDbClient, withTransaction} from "@/lib/server/database/async-storage";
import type {MediaCatalogBrowseFilters} from "@/lib/schemas/media-browse.schema";
import {AnyServerMediaDefinition} from "@/lib/media-definitions/base/media.definition.server";
import {createMediaBrowseQueryParts} from "@/lib/server/domain/media/base/media-browse.queries";
import {findSimilarMedia as findSimilarMediaQuery} from "@/lib/server/domain/media/base/media-similar.queries";
import {and, asc, count, eq, getTableColumns, gte, inArray, isNotNull, isNull, like, lte, ne, notInArray, or, sql} from "drizzle-orm";


const USER_MEDIA_INSERT_BATCH_SIZE = 200;


export async function queryInChunks<TInput, TResult>(
    items: readonly TInput[],
    runChunk: (chunk: TInput[]) => TResult[] | Promise<TResult[]>,
    chunkSize = 300,
): Promise<TResult[]> {
    const uniqueItems = [...new Set(items)];
    if (uniqueItems.length === 0) return [];

    const matches: TResult[] = [];
    for (let offset = 0; offset < uniqueItems.length; offset += chunkSize) {
        matches.push(...await runChunk(uniqueItems.slice(offset, offset + chunkSize)));
    }

    return matches;
}


export function createMediaQueries<TDef extends AnyServerMediaDefinition>(definition: TDef) {
    const baseDefinition: AnyServerMediaDefinition = definition;
    const { identity, repository: repoDefinition } = baseDefinition;

    type TListTableInsert = InferInsertModel<TDef["repository"]["tables"]["listTable"]>;
    type TListTableSelect = InferSelectModel<TDef["repository"]["tables"]["listTable"]>;
    type TMediaTableSelect = InferSelectModel<TDef["repository"]["tables"]["mediaTable"]>;

    async function bulkInsertUserMedia(rows: TListTableInsert[]) {
        const { listTable } = repoDefinition.tables;

        if (rows.length === 0) return [];

        return withTransaction(() => {
            const insertedRows: TListTableSelect[] = [];

            for (let offset = 0; offset < rows.length; offset += USER_MEDIA_INSERT_BATCH_SIZE) {
                const batch = rows.slice(offset, offset + USER_MEDIA_INSERT_BATCH_SIZE);
                const inserted = getDbClient()
                    .insert(listTable)
                    .values(batch)
                    .onConflictDoNothing({ target: [listTable.userId, listTable.mediaId] })
                    .returning().all();

                insertedRows.push(...inserted as TListTableSelect[]);
            }

            return insertedRows;
        });
    }

    function getPopularMediaRefs() {
        const { popularity, tables: { mediaTable } } = repoDefinition;

        if (!popularity) return [];

        return getDbClient()
            .select({
                id: mediaTable.id,
                releaseDate: mediaTable.releaseDate,
            })
            .from(mediaTable)
            .where(and(
                popularity.eligibility,
                isNotNull(mediaTable.releaseDate),
                ne(mediaTable.imageCover, ""),
                ne(mediaTable.releaseDate, ""),
                lte(mediaTable.releaseDate, sql`date('now')`),
            )).all().map((row) => ({
                id: row.id as number,
                releaseDate: row.releaseDate! as string,
            }));
    }

    async function searchMediadleSuggestion(query: string, limit = 20) {
        const { mediaTable } = repoDefinition.tables;

        return getDbClient()
            .select({
                id: mediaTable.id,
                name: sql<string>`${mediaTable.name}`,
            })
            .from(mediaTable)
            .where(like(mediaTable.name, `%${query.toLowerCase()}%`))
            .orderBy(mediaTable.name)
            .limit(limit);
    }

    async function searchByName(query: string, limit = 5): Promise<ProviderSearchResult[]> {
        const { mediaType } = identity;
        const { mediaTable } = repoDefinition.tables;

        const results = await getDbClient()
            .select({
                id: mediaTable.apiId,
                name: mediaTable.name,
                image: mediaTable.imageCover,
                date: mediaTable.releaseDate,
            })
            .from(mediaTable)
            .where(like(mediaTable.name, `%${query.toLowerCase()}%`))
            .orderBy(mediaTable.name)
            .limit(limit);

        return results.map((r) => ({ ...r, itemType: mediaType }));
    }

    function removeMediaFromUserList(userId: number, mediaId: number) {
        const { listTable } = repoDefinition.tables;

        return getDbClient()
            .delete(listTable)
            .where(and(eq(listTable.userId, userId), eq(listTable.mediaId, mediaId)))
            .run();
    }

    async function findSimilarMedia(mediaId: number) {
        return findSimilarMediaQuery(baseDefinition, mediaId);
    }

    async function getMediaDetailsByIds(mediaIds: number[], userId?: number): Promise<MediaInfo[]> {
        const { mediaTable, listTable } = repoDefinition.tables;

        const uniqueMediaIds = [...new Set(mediaIds)];
        if (uniqueMediaIds.length === 0) return [];

        return getDbClient()
            .select({
                id: mediaTable.id,
                name: listTable.customTitle
                    ? sql<string>`COALESCE(${listTable.customTitle}, ${mediaTable.name})`
                    : mediaTable.name,
                imageCover: mediaTable.imageCover,
                releaseDate: listTable.customReleaseDate
                    ? sql<string | null>`CASE WHEN ${listTable.id} IS NOT NULL THEN ${listTable.customReleaseDate} ELSE ${mediaTable.releaseDate} END`
                    : mediaTable.releaseDate,
                customCover: listTable.customCover,
                inUserList: isNotNull(listTable.userId).mapWith(Boolean).as("inUserList"),
            })
            .from(mediaTable)
            .leftJoin(listTable, and(
                eq(listTable.mediaId, mediaTable.id),
                userId === undefined ? sql`FALSE` : eq(listTable.userId, userId),
            ))
            .where(inArray(mediaTable.id, uniqueMediaIds));
    }

    function findById(mediaId: number): TMediaTableSelect | undefined {
        const { mediaTable } = repoDefinition.tables;

        return getDbClient()
            .select()
            .from(mediaTable)
            .where(eq(mediaTable.id, mediaId))
            .get() as TMediaTableSelect | undefined;
    }

    async function findByApiId(apiId: number | string): Promise<TMediaTableSelect | undefined> {
        const { mediaTable } = repoDefinition.tables;

        return getDbClient()
            .select()
            .from(mediaTable)
            .where(eq(mediaTable.apiId, apiId))
            .get() as TMediaTableSelect | undefined;
    }

    function lockByApiId(apiId: number | string) {
        const { mediaTable } = repoDefinition.tables;

        getDbClient()
            .update(mediaTable)
            .set({ lockStatus: true })
            .where(eq(mediaTable.apiId, apiId))
            .run();
    }

    function findByApiIds(apiIds: (number | string)[]) {
        const { mediaTable } = repoDefinition.tables;

        return queryInChunks(apiIds, (chunk) => getDbClient()
            .select({
                id: sql<number>`${mediaTable.id}`,
                apiId: sql<number | string>`${mediaTable.apiId}`,
            })
            .from(mediaTable)
            .where(inArray(mediaTable.apiId, chunk)));
    }

    async function findUserMediaIds(userId: number, mediaIds: number[]) {
        const { listTable } = repoDefinition.tables;

        if (mediaIds.length === 0) return [];

        return getDbClient()
            .select({ mediaId: listTable.mediaId })
            .from(listTable)
            .where(and(eq(listTable.userId, userId), inArray(listTable.mediaId, mediaIds)))
            .then((rows) => rows.map(({ mediaId }) => mediaId));
    }

    function findByNames(names: string[]) {
        const { mediaTable } = repoDefinition.tables;
        const normalizedNames = names.map(name => name.trim().toLowerCase()).filter(Boolean);
        const lowerNames = sql<string>`lower(trim(${mediaTable.name}))`;

        return queryInChunks(normalizedNames, (chunk) => getDbClient()
            .select({
                id: sql<number>`${mediaTable.id}`,
                name: sql<string>`${mediaTable.name}`,
                releaseDate: sql<string | null>`${mediaTable.releaseDate}`,
            })
            .from(mediaTable)
            .where(inArray(lowerNames, chunk)));
    }

    function updateUserMediaDetails(userId: number, mediaId: number, updateData: Partial<TListTableSelect> | { releaseNotificationsEnabled: boolean } | {
        customCover: string | null
    }): TListTableSelect {
        const { listTable } = repoDefinition.tables;

        const [result] = getDbClient()
            .update(listTable)
            .set({
                ...updateData,
                lastUpdated: sql`datetime('now')`,
            })
            .where(and(eq(listTable.userId, userId), eq(listTable.mediaId, mediaId)))
            .returning()
            .all();

        return result as TListTableSelect;
    }

    function findUserMedia(userId: number | undefined, mediaId: number): UserMediaWithTags<TListTableSelect> | null {
        const { listTable, tagTable } = repoDefinition.tables;

        if (!userId) return null;

        const mainUserMediaData = getDbClient()
            .select({
                ...getTableColumns(listTable),
                ratingSystem: user.ratingSystem,
            })
            .from(listTable)
            .innerJoin(user, eq(user.id, listTable.userId))
            .where(and(eq(listTable.userId, userId), eq(listTable.mediaId, mediaId)))
            .get()

        if (!mainUserMediaData) {
            return null;
        }

        const userMedia = mainUserMediaData as TListTableSelect & { ratingSystem: typeof mainUserMediaData.ratingSystem };

        const associatedTags = getDbClient()
            .select({ name: mediaTags.name })
            .from(tagTable)
            .innerJoin(mediaTags, eq(mediaTags.id, tagTable.tagId))
            .where(eq(tagTable.listId, userMedia.id as number))
            .orderBy(asc(mediaTags.name))
            .all();

        return {
            ...userMedia,
            tags: associatedTags,
        };
    }

    async function exportMediaList(userId: number): Promise<(TListTableSelect & ExportMediaList)[]> {
        const { mediaTable, listTable } = repoDefinition.tables;

        return await getDbClient()
            .select({
                externalApiId: sql<string>`${mediaTable.apiId}`,
                mediaName: sql<string>`${listTable.customTitle ?? mediaTable.name}`,
                releaseDate: sql<string | null>`${listTable.customReleaseDate ?? mediaTable.releaseDate}`,
                ...getTableColumns(listTable),
            })
            .from(listTable)
            .innerJoin(mediaTable, eq(listTable.mediaId, mediaTable.id))
            .where(eq(listTable.userId, userId)) as (TListTableSelect & ExportMediaList)[];
    }

    async function getUpcomingMedia(userId?: number, maxAWeek?: boolean): Promise<UpComingMedia[]> {
        // If userId undefined, returns all media requiring notification to be sent to their respective users.
        // If userId is defined, returns upcoming media from that user's media list.
        // `maxAWeek` should be true only for userId undefined -> media releasing in next 7 days.

        const { listTable, mediaTable } = repoDefinition.tables;

        return getDbClient()
            .select({
                mediaId: mediaTable.id,
                userId: listTable.userId,
                status: listTable.status,
                mediaName: mediaTable.name,
                date: mediaTable.releaseDate,
                imageCover: mediaTable.imageCover,
            })
            .from(mediaTable)
            .innerJoin(listTable, eq(listTable.mediaId, mediaTable.id))
            .innerJoin(userMediaSettings, and(
                eq(userMediaSettings.userId, listTable.userId),
                eq(userMediaSettings.mediaType, identity.mediaType),
            ))
            .where(and(
                userId === undefined
                    ? and(
                        eq(userMediaSettings.active, true),
                        eq(listTable.releaseNotificationsEnabled, true),
                        eq(userMediaSettings.releaseNotificationsEnabled, true),
                    )
                    : undefined,
                notInArray(listTable.status, [Status.DROPPED]),
                userId ? eq(listTable.userId, userId) : undefined,
                maxAWeek
                    ? and(
                        gte(mediaTable.releaseDate, sql`date('now')`),
                        lte(mediaTable.releaseDate, sql`date('now', '+7 days')`),
                    )
                    : or(
                        isNull(mediaTable.releaseDate),
                        gte(mediaTable.releaseDate, sql`date('now')`),
                    )
            )).orderBy(asc(mediaTable.releaseDate));
    }

    async function getReleaseCalendarMedia(userId: number, { startDate, endDate }: ReleaseCalendarRange): Promise<ReleaseCalendarItem[]> {
        const { listTable, mediaTable } = repoDefinition.tables;

        return getDbClient()
            .select({
                mediaId: mediaTable.id,
                status: listTable.status,
                mediaName: mediaTable.name,
                imageCover: mediaTable.imageCover,
                date: sql<string>`${mediaTable.releaseDate}`,
                mediaType: sql<MediaType>`${identity.mediaType}`,
            })
            .from(mediaTable)
            .innerJoin(listTable, eq(listTable.mediaId, mediaTable.id))
            .where(and(
                eq(listTable.userId, userId),
                ne(listTable.status, Status.DROPPED),
                lte(mediaTable.releaseDate, endDate),
                gte(mediaTable.releaseDate, startDate),
            ))
            .orderBy(asc(mediaTable.releaseDate), asc(mediaTable.name));
    }

    async function getMediaCategoryDetails(category: MediaCategory, name: string, filters: MediaCatalogBrowseFilters, viewerId?: number) {
        const db = getDbClient();
        const { tables: { mediaTable, listTable }, categories } = repoDefinition;

        const categoryDefinition = categories[category];
        if (!categoryDefinition) throw notFound();

        const { sourceTable, nameColumn, mediaIdColumn } = categoryDefinition;

        const filterCondition = categoryDefinition.getFilter?.(name) ?? (
            categoryDefinition.matchExact
                ? eq(nameColumn, name)
                : like(nameColumn, `%${name}%`)
        );

        const sourceCondition = (sourceTable === mediaTable)
            ? filterCondition
            : inArray(
                mediaTable.id,
                db.select({ id: mediaIdColumn })
                    .from(sourceTable)
                    .where(filterCondition),
            );

        const browse = createMediaBrowseQueryParts(baseDefinition, filters, viewerId);
        const { page, perPage, limit, offset } = resolvePagination({ page: filters.page, defaultPerPage: 24, maxPerPage: 24 });

        const [total, items] = await Promise.all([
            db.select({ value: count() })
                .from(mediaTable)
                .leftJoin(listTable, browse.viewerJoin)
                .where(and(sourceCondition, ...browse.conditions))
                .get()?.value ?? 0,

            db.select({
                mediaId: mediaTable.id,
                mediaName: mediaTable.name,
                releaseDate: mediaTable.releaseDate,
                inUserList: isNotNull(listTable.userId).mapWith(Boolean),
                imageCover: sql<string>`${mediaTable.imageCover}`.mapWith(value => getImageUrl(identity.coverDirectory, value)),
            })
                .from(mediaTable)
                .leftJoin(listTable, browse.viewerJoin)
                .where(and(sourceCondition, ...browse.conditions))
                .orderBy(...browse.orderBy([sql`JULIANDAY(${mediaTable.releaseDate}) ASC NULLS LAST`]))
                .limit(limit)
                .offset(offset),
        ]);

        return {
            page,
            items,
            total,
            perPage,
            pages: Math.ceil(total / perPage),
        };
    }

    return {
        findById,
        findByApiId,
        lockByApiId,
        findByNames,
        findByApiIds,
        searchByName,
        findUserMedia,
        findUserMediaIds,
        findSimilarMedia,
        getUpcomingMedia,
        bulkInsertUserMedia,
        getPopularMediaRefs,
        getMediaDetailsByIds,
        updateUserMediaDetails,
        exportMediaList,
        removeMediaFromUserList,
        getMediaCategoryDetails,
        getReleaseCalendarMedia,
        searchMediadleSuggestion,
    };
}


export type MediaQueries<TDef extends AnyServerMediaDefinition = AnyServerMediaDefinition> = ReturnType<typeof createMediaQueries<TDef>>;
