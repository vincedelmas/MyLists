import {Actor} from "@/server/authorization";
import {pick} from "@/shared/utils/arrays-objects";
import type {InferSelectModel} from "drizzle-orm";
import {getImageUrl} from "@/server/core/images/image-url";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {getDbClient} from "@/server/database/async-storage";
import {resolvePagination} from "@/server/database/pagination";
import {ExportMediaList} from "@/shared/types/media-list.types";
import {UpComingMedia} from "@/shared/types/notifications.types";
import type {SimpleSearch} from "@/shared/schemas/common.schema";
import {UserMediaWithTags} from "@/shared/types/user-media.types";
import {ProviderSearchResult} from "@/shared/types/provider.types";
import {MediaCategory, MediaType, Status} from "@/shared/utils/enums";
import {ReleaseCalendarItem} from "@/shared/types/release-calendar.types";
import {ReleaseCalendarRange} from "@/shared/schemas/release-calendar.schema";
import {mediaTags, user, userMediaSettings} from "@/server/database/schema";
import type {AddedMediaDetails, MediaInfo} from "@/shared/types/media-common.types";
import {getMediaTagNames} from "@/server/domain/media/base/media-filters.reads";
import {formatMyListsExportItems} from "@/server/domain/imports/mylists-format";
import {createMediaListReads} from "@/server/domain/media/base/media-list.reads";
import type {MediaCatalogBrowseFilters} from "@/shared/schemas/media-filters.schema";
import {AnyServerMediaDefinition} from "@/server/media-definitions/media.definition";
import {createMediaBrowseQueryParts} from "@/server/domain/media/base/media-browse.reads";
import {createMediaCommunityReads} from "@/server/domain/media/base/media-community.reads";
import {findSimilarMedia as findSimilarMediaQuery} from "@/server/domain/media/base/media-similar.reads";
import {and, asc, count, eq, getTableColumns, gte, inArray, isNotNull, isNull, like, lte, ne, notInArray, or, sql} from "drizzle-orm";


const QUERY_CHUNK_SIZE = 300;


export function queryInChunks<TInput, TResult>(
    items: readonly TInput[],
    runChunk: (chunk: TInput[]) => TResult[],
): TResult[] {
    const uniqueItems = [...new Set(items)];
    if (uniqueItems.length === 0) return [];

    const matches: TResult[] = [];
    for (let offset = 0; offset < uniqueItems.length; offset += QUERY_CHUNK_SIZE) {
        matches.push(...runChunk(uniqueItems.slice(offset, offset + QUERY_CHUNK_SIZE)));
    }

    return matches;
}


type DefaultEditableField<TDef extends AnyServerMediaDefinition> = Extract<
    Exclude<TDef["service"]["editableFields"][number], "imageCover" | "genres">,
    keyof InferSelectModel<TDef["persistence"]["tables"]["mediaTable"]>
>;


type CreateMediaReadsOptions<TDetails> = {
    findAllAssociatedDetails?: (mediaId: number) => TDetails | undefined;
    exportMediaListRows?: (userId: number) => (Record<string, any> & ExportMediaList)[];
};


export function createMediaReads<
    TDef extends AnyServerMediaDefinition,
    TDetails extends InferSelectModel<TDef["persistence"]["tables"]["mediaTable"]> & AddedMediaDetails =
        InferSelectModel<TDef["persistence"]["tables"]["mediaTable"]> & AddedMediaDetails,
>(definition: TDef, options?: CreateMediaReadsOptions<TDetails>) {
    const baseDefinition: AnyServerMediaDefinition = definition;
    const { identity, ingestion, persistence, service: servicePolicy } = baseDefinition;

    type TListTableSelect = InferSelectModel<TDef["persistence"]["tables"]["listTable"]>;
    type TMediaTableSelect = InferSelectModel<TDef["persistence"]["tables"]["mediaTable"]>;

    const listReads = createMediaListReads(definition);
    const communityReads = createMediaCommunityReads(definition);

    function getPopularMediaRefs() {
        const { popularity, tables: { mediaTable } } = persistence;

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

    function searchMediadleSuggestion(query: string, limit = 20) {
        const { mediaTable } = persistence.tables;

        return getDbClient()
            .select({
                id: mediaTable.id,
                name: sql<string>`${mediaTable.name}`,
            })
            .from(mediaTable)
            .where(like(mediaTable.name, `%${query.toLowerCase()}%`))
            .orderBy(mediaTable.name)
            .limit(limit)
            .all();
    }

    function searchByName(query: string, limit = 5): ProviderSearchResult[] {
        const { mediaType } = identity;
        const { mediaTable } = persistence.tables;

        const results = getDbClient()
            .select({
                id: mediaTable.apiId,
                name: mediaTable.name,
                image: mediaTable.imageCover,
                date: mediaTable.releaseDate,
            })
            .from(mediaTable)
            .where(like(mediaTable.name, `%${query.toLowerCase()}%`))
            .orderBy(mediaTable.name)
            .limit(limit)
            .all();

        return results.map((r) => ({ ...r, itemType: mediaType }));
    }

    function findSimilarMedia(mediaId: number) {
        return findSimilarMediaQuery(baseDefinition, mediaId);
    }

    function getMediaDetailsByIds(mediaIds: number[], userId?: number): MediaInfo[] {
        const { mediaTable, listTable } = persistence.tables;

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
            .where(inArray(mediaTable.id, uniqueMediaIds))
            .all();
    }

    function findById(mediaId: number): TMediaTableSelect | undefined {
        const { mediaTable } = persistence.tables;

        return getDbClient()
            .select()
            .from(mediaTable)
            .where(eq(mediaTable.id, mediaId))
            .get() as TMediaTableSelect | undefined;
    }

    function findByApiId(apiId: number | string): TMediaTableSelect | undefined {
        const { mediaTable } = persistence.tables;

        return getDbClient()
            .select()
            .from(mediaTable)
            .where(eq(mediaTable.apiId, apiId))
            .get() as TMediaTableSelect | undefined;
    }

    function findByApiIds(apiIds: (number | string)[]) {
        const { mediaTable } = persistence.tables;

        return queryInChunks(apiIds, (chunk) => getDbClient()
            .select({
                id: sql<number>`${mediaTable.id}`,
                apiId: sql<number | string>`${mediaTable.apiId}`,
            })
            .from(mediaTable)
            .where(inArray(mediaTable.apiId, chunk))
            .all());
    }

    function findUserMediaIds(userId: number, mediaIds: number[]) {
        const { listTable } = persistence.tables;

        if (mediaIds.length === 0) return [];

        return getDbClient()
            .select({ mediaId: listTable.mediaId })
            .from(listTable)
            .where(and(eq(listTable.userId, userId), inArray(listTable.mediaId, mediaIds)))
            .all()
            .map(({ mediaId }) => mediaId);
    }

    function findByNames(names: string[]) {
        const { mediaTable } = persistence.tables;
        const normalizedNames = names.map(name => name.trim().toLowerCase()).filter(Boolean);
        const lowerNames = sql<string>`lower(trim(${mediaTable.name}))`;

        return queryInChunks(normalizedNames, (chunk) => getDbClient()
            .select({
                id: sql<number>`${mediaTable.id}`,
                name: sql<string>`${mediaTable.name}`,
                releaseDate: sql<string | null>`${mediaTable.releaseDate}`,
            })
            .from(mediaTable)
            .where(inArray(lowerNames, chunk))
            .all());
    }

    function findUserMedia(userId: number | undefined, mediaId: number): UserMediaWithTags<TListTableSelect> | null {
        const { listTable, tagTable } = persistence.tables;

        if (!userId) return null;

        const mainUserMediaData = getDbClient()
            .select({
                ...getTableColumns(listTable),
                ratingSystem: user.ratingSystem,
            })
            .from(listTable)
            .innerJoin(user, eq(user.id, listTable.userId))
            .where(and(eq(listTable.userId, userId), eq(listTable.mediaId, mediaId)))
            .get();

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

    function defaultExportMediaListRows(userId: number): (TListTableSelect & ExportMediaList)[] {
        const { mediaTable, listTable } = persistence.tables;

        return getDbClient()
            .select({
                externalApiId: sql<string>`${mediaTable.apiId}`,
                mediaName: sql<string>`${listTable.customTitle ?? mediaTable.name}`,
                releaseDate: sql<string | null>`${listTable.customReleaseDate ?? mediaTable.releaseDate}`,
                ...getTableColumns(listTable),
            })
            .from(listTable)
            .innerJoin(mediaTable, eq(listTable.mediaId, mediaTable.id))
            .where(eq(listTable.userId, userId))
            .all() as (TListTableSelect & ExportMediaList)[];
    }

    function exportMediaList(userId: number) {
        const rows = (options?.exportMediaListRows ?? defaultExportMediaListRows)(userId);
        return formatMyListsExportItems(rows, identity.mediaType, ingestion.externalApiSource);
    }

    function getUpcomingMedia(userId?: number, maxAWeek?: boolean): UpComingMedia[] {
        // If userId undefined, returns all media requiring notification to be sent to their respective users.
        // If userId is defined, returns upcoming media from that user's media list.
        // `maxAWeek` should be true only for userId undefined -> media releasing in next 7 days.

        const { listTable, mediaTable } = persistence.tables;

        return getDbClient()
            .select({
                mediaId: mediaTable.id,
                userId: listTable.userId,
                mediaName: mediaTable.name,
                date: mediaTable.releaseDate,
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
                    ),
            ))
            .orderBy(asc(mediaTable.releaseDate))
            .all();
    }

    function getReleaseCalendarMedia(userId: number, { startDate, endDate }: ReleaseCalendarRange): ReleaseCalendarItem[] {
        const { listTable, mediaTable } = persistence.tables;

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
            .orderBy(asc(mediaTable.releaseDate), asc(mediaTable.name))
            .all();
    }

    function getMediaCategoryDetails(category: MediaCategory, name: string, filters: MediaCatalogBrowseFilters, viewerId?: number) {
        const db = getDbClient();
        const { tables: { mediaTable, listTable }, categories } = persistence;

        const categoryDefinition = categories[category];
        if (!categoryDefinition) throw rpcErrors.NOT_FOUND();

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

        const total = db.select({ value: count() })
            .from(mediaTable)
            .leftJoin(listTable, browse.viewerJoin)
            .where(and(sourceCondition, ...browse.conditions))
            .get()?.value ?? 0;

        const items = db.select({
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
            .offset(offset)
            .all();

        return {
            page,
            items,
            total,
            perPage,
            pages: Math.ceil(total / perPage),
        };
    }

    function getTagNames(userId: number) {
        return getMediaTagNames(identity.mediaType, userId);
    }

    function getMediaCommunityActivity(actor: Actor, mediaId: number, search: SimpleSearch) {
        const media = findById(mediaId);
        if (!media) throw rpcErrors.NOT_FOUND();

        return communityReads.getMediaCommunityActivity(actor, mediaId, search);
    }

    function getMediaAndUserDetails(userId: number | undefined, mediaId: number) {
        const mediaWithDetails = options?.findAllAssociatedDetails?.(mediaId);
        if (!mediaWithDetails) throw rpcErrors.NOT_FOUND();

        const userMedia = findUserMedia(userId, mediaId);
        const similarMedia = findSimilarMedia(mediaId);
        const followsData = communityReads.getUserFollowsMediaData(userId, mediaId);

        return {
            userMedia,
            followsData,
            similarMedia,
            media: mediaWithDetails,
        };
    }

    function getMediaEditableFields(mediaId: number) {
        const editableFields = servicePolicy.editableFields as TDef["service"]["editableFields"];
        const media = findById(mediaId);
        if (!media) throw rpcErrors.NOT_FOUND();

        const fieldKeys = editableFields.filter(
            (field): field is DefaultEditableField<TDef> => field !== "imageCover" && field !== "genres",
        );

        return {
            editableFields,
            fields: pick(media, fieldKeys),
        };
    }

    return {
        findById,
        findByApiId,
        findByNames,
        findByApiIds,
        searchByName,
        findUserMedia,
        findUserMediaIds,
        findSimilarMedia,
        getUpcomingMedia,
        getPopularMediaRefs,
        getMediaDetailsByIds,
        exportMediaList,
        getMediaCategoryDetails,
        getReleaseCalendarMedia,
        searchMediadleSuggestion,
        getTagNames,
        getMediaCommunityActivity,
        getMediaAndUserDetails,
        getMediaEditableFields,
        getMediaList: listReads.getMediaList,
        getListFilters: listReads.getListFilters,
        getUserFavorites: listReads.getUserFavorites,
        searchUserListByName: listReads.searchUserListByName,
        getSearchListFilters: listReads.getSearchListFilters,
    };
}


export type MediaReads<TDef extends AnyServerMediaDefinition = AnyServerMediaDefinition> = ReturnType<typeof createMediaReads<TDef>>;
