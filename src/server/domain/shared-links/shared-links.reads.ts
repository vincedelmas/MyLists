import {and, desc, eq} from "drizzle-orm";
import type {MediaType} from "@/shared/utils/enums";
import {capitalize} from "@/shared/utils/formatting/text";
import {getDbClient} from "@/server/database/async-storage";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {getMediaSortOptions} from "@/shared/utils/media/sorting";
import {getMediaModule} from "@/server/domain/media/media.registries";
import type {MediaListArgs} from "@/shared/schemas/media-lists.schema";
import type {DynamicListSpec} from "@/shared/schemas/dynamic-lists.schema";
import type {MediaListDataByType} from "@/server/domain/media/media-list.types";
import * as collectionReads from "@/server/domain/collections/collections.reads";
import * as dynamicListReads from "@/server/domain/dynamic-lists/dynamic-lists.reads";
import {getActiveMediaTypes, resolveMediaTypeActive} from "@/shared/utils/media/list-activation";
import {collections, dynamicLists, sharedLinks, user, userMediaSettings} from "@/server/database/schema";
import {CLEARED_PERSONAL_COMMON_FILTERS, stripPersonalScopedFilters} from "@/shared/schemas/media-filters.schema";
import type {SharedLinkTarget, SharedListFilterSearch, SharedListSearch} from "@/shared/schemas/shared-links.schema";


export const linkSelection = {
    id: sharedLinks.id,
    token: sharedLinks.token,
    createdAt: sharedLinks.createdAt,
    mediaType: sharedLinks.mediaType,
    targetKind: sharedLinks.targetKind,
    collectionId: sharedLinks.collectionId,
    dynamicListId: sharedLinks.dynamicListId,
};


export const targetCondition = (userId: number, target: SharedLinkTarget) => {
    if (target.targetKind === "tracking") {
        return and(
            eq(sharedLinks.userId, userId),
            eq(sharedLinks.targetKind, "tracking"),
            eq(sharedLinks.mediaType, target.mediaType),
        );
    }

    if (target.targetKind === "dynamic") {
        return and(
            eq(sharedLinks.userId, userId),
            eq(sharedLinks.targetKind, "dynamic"),
            eq(sharedLinks.dynamicListId, target.dynamicListId),
        );
    }

    return and(
        eq(sharedLinks.userId, userId),
        eq(sharedLinks.targetKind, "collection"),
        eq(sharedLinks.collectionId, target.collectionId),
    );
};


export const getOwnerMediaSettings = (userId: number) => getDbClient()
    .select({ active: userMediaSettings.active, mediaType: userMediaSettings.mediaType })
    .from(userMediaSettings)
    .where(eq(userMediaSettings.userId, userId))
    .all();


const resolveLink = (token: string) => {
    const link = getDbClient()
        .select({ ...linkSelection, ownerName: user.name, userId: sharedLinks.userId })
        .from(sharedLinks)
        .innerJoin(user, eq(user.id, sharedLinks.userId))
        .where(eq(sharedLinks.token, token))
        .get();

    if (!link) throw rpcErrors.NOT_FOUND();

    if (link.targetKind === "tracking") {
        const mediaType = link.mediaType!;
        if (!resolveMediaTypeActive(getOwnerMediaSettings(link.userId), mediaType)) throw rpcErrors.NOT_FOUND();

        return {
            mediaType,
            kind: "tracking" as const,
            owner: { id: link.userId, username: link.ownerName },
        };
    }

    if (link.targetKind === "dynamic") {
        return {
            kind: "dynamic" as const,
            owner: { id: link.userId, username: link.ownerName },
            view: dynamicListReads.get(link.userId, link.dynamicListId!),
            activeMediaTypes: getActiveMediaTypes(getOwnerMediaSettings(link.userId)),
        };
    }

    const collection = collectionReads.getById(link.collectionId!);
    if (!collection) throw rpcErrors.NOT_FOUND();

    return {
        kind: "collection" as const,
        owner: { id: link.userId, username: link.ownerName },
        collection: {
            id: collection.id,
            title: collection.title,
            ordered: collection.ordered,
            itemsCount: collection.itemsCount,
            mediaTypes: collection.mediaTypes,
            description: collection.description,
        },
    };
};


export const getOwn = (userId: number) => {
    const rows = getDbClient()
        .select({
            ...linkSelection,
            dynamicSpec: dynamicLists.spec,
            collectionTitle: collections.title,
            collectionPrivacy: collections.privacy,
            mediaTypeActive: userMediaSettings.active,
        })
        .from(sharedLinks)
        .leftJoin(dynamicLists, eq(dynamicLists.id, sharedLinks.dynamicListId))
        .leftJoin(collections, eq(collections.id, sharedLinks.collectionId))
        .leftJoin(userMediaSettings, and(
            eq(userMediaSettings.userId, sharedLinks.userId),
            eq(userMediaSettings.mediaType, sharedLinks.mediaType),
        ))
        .where(eq(sharedLinks.userId, userId))
        .orderBy(desc(sharedLinks.createdAt), desc(sharedLinks.id))
        .all();

    return rows.map((row) => ({
        id: row.id,
        token: row.token,
        createdAt: row.createdAt,
        mediaType: row.mediaType,
        targetKind: row.targetKind,
        collectionId: row.collectionId,
        dynamicListId: row.dynamicListId,
        collectionPrivacy: row.collectionPrivacy,
        isTargetActive: row.targetKind === "tracking" ? Boolean(row.mediaTypeActive) : true,
        title: row.targetKind === "tracking"
            ? capitalize(row.mediaType!)
            : row.targetKind === "dynamic"
                ? row.dynamicSpec!.title
                : row.collectionTitle!,
    }));
};


export const getList = async (token: string, filters: SharedListSearch) => {
    const resolved = resolveLink(token);

    if (resolved.kind === "tracking") {
        const { display: _display, mediaType: _mediaType, sorting, ...listArgs } = filters;
        const args: MediaListArgs = { ...listArgs, sorting: sorting === "default" ? undefined : sorting };
        const results = await getMediaModule(resolved.mediaType)
            .service
            .getMediaList(undefined, resolved.owner.id, args) as MediaListDataByType[typeof resolved.mediaType];

        return {
            results,
            kind: "tracking" as const,
            mediaType: resolved.mediaType,
            owner: { username: resolved.owner.username },
        };
    }

    if (resolved.kind === "dynamic") {
        const { page = 1, display: _display, ...runtimeFilters } = filters;
        const activeSet = new Set(resolved.activeMediaTypes);
        const scopedActiveTypes = resolved.view.spec.mediaTypes === "all"
            ? resolved.activeMediaTypes
            : resolved.activeMediaTypes.filter(type => resolved.view.spec.mediaTypes.includes(type));

        const rawMediaFilters = resolved.view.spec.filters.mediaFilters;
        const activeMediaFilters = rawMediaFilters
            ? Object.fromEntries(
                Object.entries(rawMediaFilters).filter(([type]) => activeSet.has(type as MediaType)),
            ) as DynamicListSpec["filters"]["mediaFilters"]
            : undefined;

        const publicView = {
            spec: {
                ...resolved.view.spec,
                filters: {
                    ...resolved.view.spec.filters,
                    mediaFilters: activeMediaFilters && Object.keys(activeMediaFilters).length > 0 ? activeMediaFilters : undefined,
                },
            },
        };

        return {
            view: publicView,
            kind: "dynamic" as const,
            activeMediaTypes: scopedActiveTypes,
            owner: { username: resolved.owner.username },
            results: dynamicListReads.getResults(resolved.owner.id, resolved.view.spec, { page, filters: runtimeFilters }),
        };
    }

    const selectedTypes = filters.mediaType
        ? resolved.collection.mediaTypes.filter(type => type === filters.mediaType)
        : resolved.collection.mediaTypes;

    const validSort = filters.sorting && filters.sorting !== "default"
        && getMediaSortOptions(selectedTypes, false).some(option => option.value === filters.sorting)
        ? filters.sorting
        : undefined;

    const { display: _display, ...collectionFilters } = filters;
    const results = collectionReads.getPaginatedItems(
        resolved.collection.id,
        resolved.collection.mediaTypes,
        {
            ...collectionFilters,
            ...CLEARED_PERSONAL_COMMON_FILTERS,
            sorting: validSort,
            mediaFilters: stripPersonalScopedFilters(filters.mediaFilters),
        },
    );

    const { id: _id, ...publicCollection } = resolved.collection;

    return {
        kind: "collection" as const,
        collection: publicCollection,
        owner: { username: resolved.owner.username },
        results: {
            ...results,
            items: results.items.map(({ mediaId, mediaName, mediaCover, orderIndex, mediaType, annotation, releaseDate }) => ({
                mediaId, mediaName, mediaCover, orderIndex, mediaType, annotation, releaseDate,
            })),
        },
    };
};


export const getFilters = async (token: string) => {
    const resolved = resolveLink(token);

    if (resolved.kind === "tracking") return getMediaModule(resolved.mediaType).service.getListFilters(resolved.owner.id);
    if (resolved.kind === "dynamic") return dynamicListReads.getFilterOptions(resolved.owner.id, resolved.view.spec);

    return collectionReads.getFilterOptionsForCollection(resolved.collection.id, resolved.collection.mediaTypes);
};


export const searchFilters = async (params: SharedListFilterSearch) => {
    const resolved = resolveLink(params.token);

    if (resolved.kind === "tracking") {
        if (params.mediaType !== resolved.mediaType) throw rpcErrors.NOT_FOUND();
        return getMediaModule(resolved.mediaType).service.getSearchListFilters(resolved.owner.id, params.query, params.field);
    }

    if (resolved.kind === "dynamic") {
        return dynamicListReads.searchFilters(resolved.owner.id, resolved.view.spec, {
            field: params.field,
            query: params.query,
            mediaType: params.mediaType,
        });
    }

    if (!resolved.collection.mediaTypes.includes(params.mediaType)) return [];

    return collectionReads.searchFiltersForCollection({
        field: params.field,
        query: params.query,
        mediaType: params.mediaType,
        collectionId: resolved.collection.id,
    });
};
