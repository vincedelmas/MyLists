import {alias} from "drizzle-orm/sqlite-core";
import {paginate} from "@/server/database/pagination";
import {toItemKey} from "@/shared/utils/media/item-key";
import {getImageUrl} from "@/server/core/images/image-url";
import {getDbClient} from "@/server/database/async-storage";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import type {MediaInfo} from "@/shared/types/media-common.types";
import {getMediaSortOptions} from "@/shared/utils/media/sorting";
import {getMediaModule} from "@/server/domain/media/media.registries";
import {DenialReason, MediaType, PrivacyType} from "@/shared/utils/enums";
import type {CollectionItemInput} from "@/shared/types/collections.types";
import type {UserListViewsSearch} from "@/shared/schemas/media-lists.schema";
import type {MediaBrowseFilters} from "@/shared/schemas/media-filters.schema";
import {ALL_MEDIA_TYPES} from "@/shared/media-definitions/definition.registry";
import {MEDIA_SORT_DEFINITIONS} from "@/shared/media-definitions/base/media-sorting";
import {getServerMediaDefinition} from "@/server/media-definitions/definition.registry";
import {createMediaBrowseQueryParts} from "@/server/domain/media/base/media-browse.reads";
import {collectionItems, collectionLikes, collections, user} from "@/server/database/schema";
import type {CollectionFilterSearch, CommunitySearch} from "@/shared/schemas/collections.schema";
import {and, asc, count, desc, eq, getTableColumns, isNotNull, isNull, like, max, or, sql, type SQL} from "drizzle-orm";
import {collectStaticMediaFilterOptions, searchMediaMetadataFilterOptions} from "@/server/domain/media/base/media-filters.reads";
import {
    type Actor,
    collectionPolicy,
    decideCollection,
    getCollectionCapabilities,
    profileCollectionVisibilityCondition,
} from "@/server/authorization";


const communityCollectionOrder = [desc(collections.likeCount), desc(collections.viewCount), desc(collections.id)];


export const getCollectionMediaTypesSelection = () => sql<MediaType[]>`(
    SELECT json_group_array(DISTINCT ${collectionItems.mediaType})
    FROM ${collectionItems}
    WHERE ${collectionItems.collectionId} = ${collections.id}
)`.mapWith((value) => {
    const mediaTypes: MediaType[] = JSON.parse(String(value));
    return ALL_MEDIA_TYPES.filter(mediaType => mediaTypes.includes(mediaType));
});


const collectionContainsMediaType = (mediaType: MediaType) => sql`EXISTS (
    SELECT 1
    FROM ${collectionItems}
    WHERE ${collectionItems.collectionId} = ${collections.id}
        AND ${collectionItems.mediaType} = ${mediaType}
)`;


const getCollectionFilterMediaIds = (collectionId: number, mediaType: MediaType, viewerId: number | undefined, library?: MediaBrowseFilters["library"]) => {
    if (library && viewerId === undefined) {
        throw rpcErrors.BAD_REQUEST({ message: "Sign in to filter by your own list." });
    }

    const { listTable } = getServerMediaDefinition(mediaType).persistence.tables;

    return getDbClient()
        .select({ mediaId: collectionItems.mediaId })
        .from(collectionItems)
        .leftJoin(listTable, and(eq(listTable.mediaId, collectionItems.mediaId), viewerId === undefined
            ? sql`FALSE` : eq(listTable.userId, viewerId)))
        .where(and(
            eq(collectionItems.collectionId, collectionId),
            eq(collectionItems.mediaType, mediaType),
            library === "in" ? isNotNull(listTable.userId) : undefined,
            library === "out" ? isNull(listTable.userId) : undefined,
        ));
};


const collectionSelection = {
    ...getTableColumns(collections),
    ownerName: user.name,
    ownerImage: user.image,
    ownerPrivacy: user.privacy,
    mediaTypes: getCollectionMediaTypesSelection(),
    itemsCount: sql<number>`(
        SELECT COUNT(*)
        FROM ${collectionItems}
        WHERE ${collectionItems.collectionId} = ${collections.id}
    )`,
};


const previewItemsSelection = sql`(
    SELECT json_group_array(json_object('mediaId', media_id, 'mediaType', media_type))
    FROM (
        SELECT ${collectionItems.mediaId} AS media_id, ${collectionItems.mediaType} AS media_type
        FROM ${collectionItems}
        WHERE ${collectionItems.collectionId} = ${collections.id}
        ORDER BY ${collectionItems.orderIndex} ASC
        LIMIT 4
    )
)`.mapWith((value) => {
    return JSON.parse(String(value)) as { mediaId: number; mediaType: MediaType }[];
});


const getCollectionPage = (conditions: SQL | undefined, limit: number, offset: number, order: SQL[]) => {
    // Limit the IDs before evaluating counts, media types and previews.
    const pageCollections = getDbClient()
        .select({ id: collections.id })
        .from(collections)
        .innerJoin(user, eq(collections.ownerId, user.id))
        .where(conditions)
        .orderBy(...order)
        .limit(limit)
        .offset(offset)
        .as("page_collections");

    return getDbClient()
        .select({ ...collectionSelection, previewItems: previewItemsSelection })
        .from(pageCollections)
        .innerJoin(collections, eq(collections.id, pageCollections.id))
        .innerJoin(user, eq(collections.ownerId, user.id))
        .orderBy(...order)
        .all();
};


const getMediaLookup = (items: CollectionItemInput[], viewerId?: number) => {
    const idsByType = new Map<MediaType, Set<number>>();
    for (const item of items) {
        const ids = idsByType.get(item.mediaType) ?? new Set<number>();
        ids.add(item.mediaId);
        idsByType.set(item.mediaType, ids);
    }

    const mediaLookup = new Map<string, MediaInfo>();
    for (const [mediaType, ids] of idsByType) {
        const mediaDetails = getMediaModule(mediaType).reads.getMediaDetailsByIds([...ids], viewerId);
        for (const media of mediaDetails) {
            mediaLookup.set(toItemKey({ mediaType, mediaId: media.id }), media);
        }
    }

    return mediaLookup;
};


const enrichWithPreviews = (rows: ReturnType<typeof getCollectionPage>, actor: Actor) => {
    if (rows.length === 0) return [];

    const mediaLookup = getMediaLookup(rows.flatMap(collection => collection.previewItems));

    return rows.map(row => {
        const { ownerPrivacy, previewItems, viewCount: _vc, createdAt: _ca, updatedAt: _ua, ...collection } = row;
        const policyCapabilities = collectionPolicy.capabilities(actor, { ...collection, ownerPrivacy });

        return {
            ...collection,
            capabilities: {
                edit: policyCapabilities.edit,
                delete: policyCapabilities.delete,
            },
            previews: previewItems.map((item) => {
                const media = mediaLookup.get(toItemKey(item));
                if (!media) return null;

                return {
                    mediaId: media.id,
                    mediaType: item.mediaType,
                    mediaCover: getImageUrl(getServerMediaDefinition(item.mediaType).identity.coverDirectory, media.imageCover),
                };
            }).filter((item): item is NonNullable<typeof item> => item !== null),
        };
    });
};


export const getById = (collectionId: number) => {
    return getDbClient()
        .select(collectionSelection)
        .from(collections)
        .innerJoin(user, eq(collections.ownerId, user.id))
        .where(eq(collections.id, collectionId))
        .get();
};


export const getAuthorized = (collectionId: number, mode: "read" | "edit", actor: Actor) => {
    const collection = getById(collectionId);
    if (!collection) throw rpcErrors.NOT_FOUND();

    const decision = decideCollection(actor, mode, collection);
    if (!decision.allowed) {
        throw rpcErrors.PROFILE_ACCESS_DENIED({
            data: { visibility: decision.reason === DenialReason.PROFILE_RESTRICTED ? "restricted" : "private" },
        });
    }

    return collection;
};


export const getItems = (collectionId: number) => {
    return getDbClient()
        .select()
        .from(collectionItems)
        .where(eq(collectionItems.collectionId, collectionId))
        .orderBy(asc(collectionItems.orderIndex))
        .all();
};


export const getMaxItemOrder = (collectionId: number) => {
    return getDbClient()
        .select({ maxOrder: max(collectionItems.orderIndex) })
        .from(collectionItems)
        .where(eq(collectionItems.collectionId, collectionId))
        .get()?.maxOrder ?? 0;
};


export const findLiked = (userId: number, collectionId: number) => {
    return getDbClient()
        .select()
        .from(collectionLikes)
        .where(and(eq(collectionLikes.userId, userId), eq(collectionLikes.collectionId, collectionId)))
        .get();
};


export const getPaginatedItems = (collectionId: number, mediaTypes: MediaType[], filters: MediaBrowseFilters, viewerId?: number) => {
    const selectedTypes = filters.mediaType ? mediaTypes.filter(type => type === filters.mediaType) : mediaTypes;
    const sortKey = filters.sorting && filters.sorting !== "default" ? filters.sorting : undefined;
    const sort = sortKey ? MEDIA_SORT_DEFINITIONS[sortKey] : undefined;

    if (sortKey && !getMediaSortOptions(selectedTypes, true).some(option => option.value === sortKey)) {
        throw rpcErrors.BAD_REQUEST({ message: "This sorting is not available for these media types." });
    }

    const db = getDbClient();
    const queries = selectedTypes.map(mediaType => {
        const definition = getServerMediaDefinition(mediaType);
        const { mediaTable, listTable } = definition.persistence.tables;
        const browse = createMediaBrowseQueryParts(definition, filters, viewerId);

        return db
            .select({
                ...getTableColumns(collectionItems),
                mediaId: browse.selection.mediaId.as("media_id"),
                mediaName: browse.selection.mediaName.as("media_name"),
                inUserList: browse.selection.inUserList.as("in_user_list"),
                releaseDate: browse.selection.releaseDate.as("release_date"),
                imageCover: sql<string>`COALESCE(${listTable.customCover}, ${mediaTable.imageCover})`.as("image_cover"),
                sortValue: sql`${sort ? definition.persistence.sortColumns[sort.field]! : collectionItems.orderIndex}`.as("sort_value"),
            })
            .from(collectionItems)
            .innerJoin(mediaTable, eq(mediaTable.id, collectionItems.mediaId))
            .leftJoin(listTable, browse.viewerJoin)
            .where(and(
                eq(collectionItems.mediaType, mediaType),
                eq(collectionItems.collectionId, collectionId),
                ...browse.conditions,
            ))
            .$dynamic();
    });

    const [firstQuery, ...otherQueries] = queries;
    for (const query of otherQueries) {
        firstQuery.unionAll(query);
    }

    const combinedQuery = firstQuery?.as("collection_results");
    const direction = sort?.direction === "desc" ? sql`DESC` : sql`ASC`;

    const result = paginate({
        perPage: 24,
        maxPerPage: 24,
        page: filters.page,
        getTotal: () => combinedQuery
            ? db
                .select({ count: count() })
                .from(combinedQuery)
                .get()!.count
            : 0,
        getItems: ({ limit, offset }) => combinedQuery
            ? db.select()
                .from(combinedQuery)
                .orderBy(
                    sql`${combinedQuery.sortValue} ${direction} NULLS LAST`,
                    sql`${combinedQuery.mediaName} COLLATE NOCASE ASC`,
                    asc(combinedQuery.mediaType),
                    asc(combinedQuery.mediaId),
                )
                .limit(limit)
                .offset(offset)
                .all()
            : [],
    });

    return {
        ...result,
        items: result.items.map(({ imageCover, sortValue: _sortValue, ...item }) => ({
            ...item,
            mediaCover: getImageUrl(getServerMediaDefinition(item.mediaType).identity.coverDirectory, imageCover),
        })),
    };
};


export const getDetails = (collectionId: number, mode: "read", actor: Actor, filters: MediaBrowseFilters = { page: 1 }) => {
    const collection = getAuthorized(collectionId, mode, actor);

    const viewerId = actor.kind === "user" ? actor.id : undefined;
    const isLiked = actor.kind === "user" ? findLiked(actor.id, collectionId) : null;

    const capabilities = getCollectionCapabilities(actor, collection);
    const results = getPaginatedItems(collectionId, collection.mediaTypes, filters, viewerId);

    return {
        ...results,
        collection,
        capabilities,
        isLiked: !!isLiked,
    };
};


export const getEditDetails = (collectionId: number, actor: Actor) => {
    const collection = getDbClient()
        .select({
            id: collections.id,
            title: collections.title,
            ownerPrivacy: user.privacy,
            ownerId: collections.ownerId,
            ordered: collections.ordered,
            privacy: collections.privacy,
            description: collections.description,
        }).from(collections)
        .innerJoin(user, eq(collections.ownerId, user.id))
        .where(eq(collections.id, collectionId))
        .get();

    if (!collection) throw rpcErrors.NOT_FOUND();

    const decision = decideCollection(actor, "edit", collection);
    if (!decision.allowed) {
        throw rpcErrors.PROFILE_ACCESS_DENIED({
            data: { visibility: decision.reason === DenialReason.PROFILE_RESTRICTED ? "restricted" : "private" },
        });
    }

    const items = getItems(collectionId);
    const viewerId = actor.kind === "user" ? actor.id : undefined;

    const mediaMap = getMediaLookup(items, viewerId);

    return {
        collection: {
            title: collection.title,
            ordered: collection.ordered,
            privacy: collection.privacy,
            description: collection.description,
        },
        items: items.map((item) => {
            const media = mediaMap.get(toItemKey(item))!;

            return {
                mediaId: item.mediaId,
                mediaName: media.name,
                mediaType: item.mediaType,
                annotation: item.annotation,
                mediaCover: getImageUrl(getServerMediaDefinition(item.mediaType).identity.coverDirectory, media.customCover ?? media.imageCover),
            };
        }),
    };
};


export const getFilterOptionsForCollection = (collectionId: number, mediaTypes: MediaType[], viewerId?: number, library?: MediaBrowseFilters["library"]) => {
    return collectStaticMediaFilterOptions({
        userId: viewerId,
        includeActivityYears: true,
        includePersonal: viewerId !== undefined && library !== "out",
        sources: mediaTypes.map(mediaType => ({
            mediaType,
            definition: getServerMediaDefinition(mediaType).persistence,
            mediaIds: getCollectionFilterMediaIds(collectionId, mediaType, viewerId, library).getSQL(),
        })),
    });
};


export const getFilterOptions = (collectionId: number, actor: Actor, library?: MediaBrowseFilters["library"]) => {
    const collection = getAuthorized(collectionId, "read", actor);
    return getFilterOptionsForCollection(
        collectionId,
        collection.mediaTypes,
        actor.kind === "user" ? actor.id : undefined,
        library,
    );
};


export const searchFiltersForCollection = ({ collectionId, mediaType, field, query, library }: CollectionFilterSearch, viewerId?: number) => {
    const definition = getServerMediaDefinition(mediaType).persistence;
    const mediaIds = getCollectionFilterMediaIds(collectionId, mediaType, viewerId, library).getSQL();
    return searchMediaMetadataFilterOptions(definition, { mediaIds, userId: viewerId }, field, query);
};


export const searchFilters = (search: CollectionFilterSearch, actor: Actor) => {
    getAuthorized(search.collectionId, "read", actor);
    return searchFiltersForCollection(search, actor.kind === "user" ? actor.id : undefined);
};


export const getPinnedCollections = (targetUserId: number, actor: Actor) => {
    return getDbClient()
        .select({
            id: collections.id,
            title: collections.title,
            privacy: collections.privacy,
            itemsCount: collectionSelection.itemsCount,
            profilePosition: collections.profilePosition,
        }).from(collections)
        .where(and(
            eq(collections.ownerId, targetUserId),
            isNotNull(collections.profilePosition),
            profileCollectionVisibilityCondition(actor, targetUserId),
        )).orderBy(asc(collections.profilePosition))
        .all();
};


export const getPaginatedUserCollections = (
    targetUserId: number,
    params: Pick<UserListViewsSearch, "page" | "perPage" | "search" | "mediaType" | "pinnedOnly">,
    actor: Actor,
    publicOnly = false,
) => {
    const searchFilter = params.search?.trim();

    const conditions = and(
        searchFilter ? like(collections.title, `%${searchFilter}%`) : undefined,
        profileCollectionVisibilityCondition(actor, targetUserId),
        publicOnly ? eq(collections.privacy, PrivacyType.PUBLIC) : undefined,
        eq(collections.ownerId, targetUserId),
        params.mediaType ? collectionContainsMediaType(params.mediaType) : undefined,
        params.pinnedOnly ? isNotNull(collections.profilePosition) : undefined,
    );

    const paginated = paginate({
        perPage: 12,
        maxPerPage: 12,
        page: params.page,
        getTotal: () => {
            return getDbClient()
                .select({ count: count() })
                .from(collections)
                .where(conditions)
                .get()?.count ?? 0;
        },
        getItems: ({ limit, offset }) => {
            return getCollectionPage(conditions, limit, offset, [desc(collections.likeCount), desc(collections.id)]);
        },
    });

    return {
        ...paginated,
        items: enrichWithPreviews(paginated.items, actor),
    };
};


export const getPublicCollections = (params: CommunitySearch, actor: Actor) => {
    const searchFilter = params.search?.trim();

    const searchCondition = searchFilter
        ? or(
            like(user.name, `%${searchFilter}%`),
            like(collections.title, `%${searchFilter}%`),
            like(collections.description, `%${searchFilter}%`),
        )
        : undefined;

    const conditions = and(
        eq(collections.privacy, PrivacyType.PUBLIC),
        params.mediaType ? collectionContainsMediaType(params.mediaType) : undefined,
        searchCondition,
    );

    const paginated = paginate({
        perPage: 12,
        maxPerPage: 12,
        page: params.page,
        getTotal: () => {
            return getDbClient()
                .select({ count: count() })
                .from(collections)
                .innerJoin(user, eq(collections.ownerId, user.id))
                .where(conditions)
                .get()?.count ?? 0;
        },
        getItems: ({ limit, offset }) => {
            return getCollectionPage(conditions, limit, offset, communityCollectionOrder);
        },
    });

    return {
        total: paginated.total,
        pages: paginated.pages,
        items: enrichWithPreviews(paginated.items, actor),
    };
};


export const getMediaCommunityCollections = (mediaId: number, mediaType: MediaType, actor: Actor) => {
    const rows = getDbClient()
        .select({
            ...collectionSelection,
            previewItems: previewItemsSelection,
        })
        .from(collections)
        .innerJoin(user, eq(collections.ownerId, user.id))
        .innerJoin(collectionItems, and(
            eq(collectionItems.mediaId, mediaId),
            eq(collectionItems.mediaType, mediaType),
            eq(collectionItems.collectionId, collections.id),
        ))
        .where(eq(collections.privacy, PrivacyType.PUBLIC))
        .orderBy(...communityCollectionOrder)
        .limit(6)
        .all();

    return enrichWithPreviews(rows, actor);
};


export const getUserMemberships = (ownerId: number, mediaId: number, mediaType: MediaType) => {
    const matchingItem = alias(collectionItems, "matchingItem");

    return getDbClient()
        .select({
            id: collections.id,
            title: collections.title,
            privacy: collections.privacy,
            itemsCount: collectionSelection.itemsCount,
            hasMedia: sql<boolean>`CASE WHEN ${matchingItem.id} IS NULL THEN 0 ELSE 1 END`.mapWith(Boolean).as("hasMedia"),
        })
        .from(collections)
        .leftJoin(matchingItem, and(
            eq(matchingItem.mediaId, mediaId),
            eq(matchingItem.mediaType, mediaType),
            eq(matchingItem.collectionId, collections.id),
        ))
        .where(eq(collections.ownerId, ownerId))
        .orderBy(asc(collections.title))
        .all();
};
