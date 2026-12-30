import {user} from "@/server/database/schema";
import {getDbClient} from "@/server/database/async-storage";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import type {MediaListArgs} from "@/shared/schemas/media-lists.schema";
import type {SelectResultFields} from "drizzle-orm/query-builders/select.types";
import {and, asc, count, eq, inArray, notInArray, sql} from "drizzle-orm";
import {resolvePagination, resolveSorting} from "@/server/database/pagination";
import type {MediaListBaseRow} from "@/server/domain/media/media-list.types";
import {createMediaSortOrder} from "@/server/domain/media/base/media-sorting.reads";
import type {BrowseFilterOptions, MediaListData} from "@/shared/types/media-list.types";
import {getMediaDefinition, type MediaMetadataFilterKey} from "@/shared/media-definitions/definition.registry";
import type {AnyMediaPersistenceDefinition, AnyServerMediaDefinition} from "@/server/domain/media/base/media.definition";
import {
    collectStaticMediaFilterOptions,
    getMediaCommonFilterConditions,
    getMediaNameSearchCondition,
    getMediaScopedFilterConditions,
    searchMediaMetadataFilterOptions,
} from "@/server/domain/media/base/media-filters.reads";


export const getMediaListSelection = (definition: AnyMediaPersistenceDefinition) => {
    const { tables: { listTable, mediaTable }, expressions, listSelectionExtras } = definition;

    return {
        userId: listTable.userId,
        mediaId: listTable.mediaId,
        status: listTable.status,
        rating: listTable.rating,
        comment: listTable.comment,
        favorite: listTable.favorite,
        customCover: listTable.customCover,
        imageCover: mediaTable.imageCover,
        mediaName: expressions.listTitle,
        ...listSelectionExtras,
        ratingSystem: user.ratingSystem,
    };
};


export const createMediaListReads = <TDef extends AnyServerMediaDefinition>(serverDefinition: TDef) => {
    const { persistence: definition, identity: { mediaType } } = serverDefinition;
    const { tables: { listTable, mediaTable }, expressions } = definition;

    type TListItem = MediaListBaseRow & SelectResultFields<TDef["persistence"]["listSelectionExtras"]>;

    const getUserMediaIdsSql = (userId: number) => getDbClient()
        .select({ mediaId: listTable.mediaId })
        .from(listTable)
        .where(eq(listTable.userId, userId))
        .getSQL();

    return {
        getListFilters(userId: number): BrowseFilterOptions {
            return collectStaticMediaFilterOptions({
                userId,
                allUserTags: true,
                includeActivityYears: true,
                sources: [{
                    mediaType,
                    definition,
                    mediaIds: getUserMediaIdsSql(userId),
                }],
            });
        },

        getSearchListFilters(userId: number, query: string, field: MediaMetadataFilterKey) {
            return searchMediaMetadataFilterOptions(definition, { mediaIds: getUserMediaIdsSql(userId), userId }, field, query);
        },

        getUserFavorites(userId: number, limit = 7) {
            return getDbClient()
                .select({
                    mediaId: mediaTable.id,
                    mediaCover: mediaTable.imageCover,
                    customCover: listTable.customCover,
                    mediaName: expressions.listTitle,
                    releaseDate: expressions.listReleaseDate,
                }).from(listTable)
                .innerJoin(mediaTable, eq(listTable.mediaId, mediaTable.id))
                .where(and(eq(listTable.userId, userId), eq(listTable.favorite, true)))
                .limit(limit)
                .all();
        },

        searchUserListByName(userId: number, query: string, limit = 10) {
            return getDbClient()
                .selectDistinct({
                    mediaId: mediaTable.id,
                    mediaName: expressions.listTitle,
                    mediaCover: mediaTable.imageCover,
                    customCover: listTable.customCover,
                    releaseDate: expressions.listReleaseDate,
                }).from(listTable)
                .innerJoin(mediaTable, eq(listTable.mediaId, mediaTable.id))
                .where(and(eq(listTable.userId, userId), getMediaNameSearchCondition(expressions.titleSearchColumns, query)))
                .orderBy(asc(expressions.listTitle))
                .limit(limit)
                .all();
        },

        getMediaList(currentUserId: number | undefined, userId: number, args: MediaListArgs): MediaListData<TListItem> {
            const { sorting: { options: availableSorting, default: defaultSort } } = getMediaDefinition(mediaType);
            const { page, perPage, offset, limit } = resolvePagination({ page: args.page, perPage: args.perPage, defaultPerPage: 24 });
            const sortKeyName = resolveSorting(args.sorting, availableSorting, defaultSort);

            if (args.hideCommon && currentUserId === undefined) {
                throw rpcErrors.BAD_REQUEST({ message: "Sign in to hide media in your own list." });
            }

            const conditions = [
                eq(listTable.userId, userId),
                ...getMediaCommonFilterConditions(definition, args, userId),
                ...getMediaScopedFilterConditions(definition, args.mediaFilters?.[mediaType], userId),
            ];

            if (args.hideCommon && currentUserId && currentUserId !== userId) {
                conditions.push(notInArray(listTable.mediaId, getDbClient()
                    .select({ mediaId: listTable.mediaId })
                    .from(listTable)
                    .where(eq(listTable.userId, currentUserId))));
            }

            const whereClause = and(...conditions);

            const finalQuery = getDbClient()
                .select(getMediaListSelection(definition))
                .from(listTable)
                .innerJoin(user, eq(listTable.userId, user.id))
                .innerJoin(mediaTable, eq(listTable.mediaId, mediaTable.id))
                .where(whereClause)
                .orderBy(
                    createMediaSortOrder(sortKeyName, definition.sortColumns),
                    sql`${definition.sortColumns.title} ASC`,
                    sql`${mediaTable.id} ASC`,
                )
                .limit(limit)
                .offset(offset);

            const countQueryBuilder = getDbClient()
                .select({ count: count() })
                .from(listTable)
                .innerJoin(mediaTable, eq(listTable.mediaId, mediaTable.id))
                .where(whereClause);

            const results = finalQuery.all();
            const totalResult = countQueryBuilder.get();

            const totalItems = totalResult?.count ?? 0;
            const totalPages = Math.ceil(totalItems / perPage);

            let commonIdsSet = new Set<number>();
            if (currentUserId && currentUserId !== userId && !args.hideCommon && results.length > 0) {
                const mediaIds = results.map(m => m.mediaId);
                const commonMediaIdsResult = getDbClient()
                    .select({ mediaId: listTable.mediaId })
                    .from(listTable)
                    .where(and(eq(listTable.userId, currentUserId), inArray(listTable.mediaId, mediaIds)))
                    .all();

                commonIdsSet = new Set(commonMediaIdsResult.map(m => m.mediaId));
            }

            const processedResults = results.map(({ customCover, ...item }) => ({
                ...item,
                common: commonIdsSet.has(item.mediaId),
                imageCover: customCover ?? item.imageCover,
            }));

            return {
                items: processedResults as TListItem[],
                pagination: {
                    page,
                    perPage,
                    totalPages,
                    totalItems,
                    sorting: sortKeyName,
                    availableSorting: [...availableSorting],
                },
            };
        },
    };
};
