import {randomBytes} from "node:crypto";
import {and, desc, eq} from "drizzle-orm";
import type {MediaType} from "@/lib/utils/enums";
import {notFound} from "@tanstack/react-router";
import {capitalize} from "@/lib/utils/formatting/text";
import {FormattedError} from "@/lib/utils/error-classes";
import {getMediaSortOptions} from "@/lib/utils/media/sorting";
import type {MediaListArgs} from "@/lib/schemas/media-lists.schema";
import {stripPersonalScopedFilters} from "@/lib/schemas/media-filters.schema";
import {MediaServiceRegistry} from "@/lib/server/domain/media/media.registries";
import {getDbClient, withTransaction} from "@/lib/server/database/async-storage";
import type {MediaListDataByType} from "@/lib/server/domain/media/media-list.types";
import type {DynamicListRuntimeFilters, DynamicListSpec} from "@/lib/schemas/dynamic-lists.schema";
import {CollectionsRepository} from "@/lib/server/domain/collections/collections.repository";
import {getActiveMediaTypes, resolveMediaTypeActive} from "@/lib/utils/media/list-activation";
import {dynamicListsRepository} from "@/lib/server/domain/dynamic-lists/dynamic-lists.repository";
import {mediaBrowseFiltersBaseSchema, type MediaBrowseFilters} from "@/lib/schemas/media-browse.schema";
import {collections, dynamicLists, sharedLinks, user, userMediaSettings} from "@/lib/server/database/schema";
import type {SharedLinkTarget, SharedListFilterSearch, SharedListSearch} from "@/lib/schemas/shared-links.schema";
import {getDynamicListFilterOptions, getDynamicListResults, searchDynamicListFilters} from "@/lib/server/domain/dynamic-lists/dynamic-lists.queries";


const linkSelection = {
    id: sharedLinks.id,
    token: sharedLinks.token,
    createdAt: sharedLinks.createdAt,
    mediaType: sharedLinks.mediaType,
    targetKind: sharedLinks.targetKind,
    collectionId: sharedLinks.collectionId,
    dynamicListId: sharedLinks.dynamicListId,
};


const targetCondition = (userId: number, target: SharedLinkTarget) => {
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


const parseBrowseSortKey = (sorting?: string): MediaBrowseFilters["sorting"] => {
    if (!sorting) return undefined;
    const parsed = mediaBrowseFiltersBaseSchema.shape.sorting.safeParse(sorting);
    return parsed.success ? parsed.data : undefined;
};


const getOwnerMediaSettings = (userId: number) => getDbClient()
    .select({ active: userMediaSettings.active, mediaType: userMediaSettings.mediaType })
    .from(userMediaSettings)
    .where(eq(userMediaSettings.userId, userId))
    .all();


export class SharedLinksService {
    constructor(
        private collectionsRepository: typeof CollectionsRepository,
        private mediaRegistry: MediaServiceRegistry,
    ) {
    }

    getOwnLinks(userId: number) {
        const rows = getDbClient()
            .select({
                ...linkSelection,
                dynamicSpec: dynamicLists.spec,
                collectionTitle: collections.title,
                collectionPrivacy: collections.privacy,
                mediaTypeActive: userMediaSettings.active,
            }).from(sharedLinks)
            .leftJoin(dynamicLists, eq(dynamicLists.id, sharedLinks.dynamicListId))
            .leftJoin(collections, eq(collections.id, sharedLinks.collectionId))
            .leftJoin(userMediaSettings, and(
                eq(userMediaSettings.userId, sharedLinks.userId),
                eq(userMediaSettings.mediaType, sharedLinks.mediaType),
            )).where(eq(sharedLinks.userId, userId))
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
    }

    enableLink(userId: number, target: SharedLinkTarget) {
        return withTransaction(() => {
            this._assertOwnerTarget(userId, target);

            const db = getDbClient();
            const existing = db
                .select(linkSelection)
                .from(sharedLinks)
                .where(targetCondition(userId, target))
                .get();

            if (existing) return existing;

            return db
                .insert(sharedLinks)
                .values({
                    userId,
                    targetKind: target.targetKind,
                    token: randomBytes(24).toString("base64url"),
                    mediaType: target.targetKind === "tracking" ? target.mediaType : null,
                    dynamicListId: target.targetKind === "dynamic" ? target.dynamicListId : null,
                    collectionId: target.targetKind === "collection" ? target.collectionId : null,
                }).returning(linkSelection)
                .get();
        });
    }

    revokeLink(userId: number, id: number) {
        const deleted = getDbClient()
            .delete(sharedLinks)
            .where(and(eq(sharedLinks.id, id), eq(sharedLinks.userId, userId)))
            .returning({ id: sharedLinks.id })
            .get();

        if (!deleted) {
            throw new FormattedError("Shared link not found.");
        }
    }

    async getSharedList(token: string, filters: SharedListSearch) {
        const resolved = this._resolveLink(token);

        if (resolved.kind === "tracking") {
            const { display: _display, mediaType: _mediaType, ...listArgs } = filters;
            const args: MediaListArgs = listArgs;
            const results = await this.mediaRegistry
                .get(resolved.mediaType)
                .getMediaList(undefined, resolved.owner.id, args) as MediaListDataByType[typeof resolved.mediaType];

            return {
                results,
                kind: "tracking" as const,
                mediaType: resolved.mediaType,
                owner: { username: resolved.owner.username },
            };
        }

        if (resolved.kind === "dynamic") {
            const { page = 1, display: _display, sorting, ...rest } = filters;
            const runtimeFilters: DynamicListRuntimeFilters = { ...rest, sorting: parseBrowseSortKey(sorting) };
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

            const activeTagIds = new Set(
                Object.values(activeMediaFilters ?? {})
                    .flatMap(entry => entry.tagRules ?? [])
                    .flatMap(rule => [...(rule.tags ?? []), ...(rule.excludeTags ?? [])]),
            );

            const publicView = {
                tagNames: Object.fromEntries(
                    Object.entries(resolved.view.tagNames).filter(([id]) => activeTagIds.has(Number(id))),
                ),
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
                results: getDynamicListResults(resolved.owner.id, resolved.view.spec, { page, filters: runtimeFilters }),
            };
        }

        const selectedTypes = filters.mediaType
            ? resolved.collection.mediaTypes.filter(type => type === filters.mediaType)
            : resolved.collection.mediaTypes;

        const parsedSort = parseBrowseSortKey(filters.sorting);
        const validSort = parsedSort && parsedSort !== "default"
        && getMediaSortOptions(selectedTypes, false).some(option => option.value === parsedSort)
            ? parsedSort
            : undefined;

        const results = await this.collectionsRepository.getPaginatedCollectionItems(
            resolved.collection.id,
            resolved.collection.mediaTypes,
            {
                page: filters.page,
                sorting: validSort,
                search: filters.search,
                mediaType: filters.mediaType,
                minReleaseYear: filters.minReleaseYear,
                maxReleaseYear: filters.maxReleaseYear,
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
    }

    async getSharedListFilters(token: string) {
        const resolved = this._resolveLink(token);

        if (resolved.kind === "tracking") return this.mediaRegistry.get(resolved.mediaType).getListFilters(resolved.owner.id);
        if (resolved.kind === "dynamic") return getDynamicListFilterOptions(resolved.owner.id, resolved.view.spec);

        return this.collectionsRepository.getCollectionFilterOptions(resolved.collection.id, resolved.collection.mediaTypes);
    }

    async searchSharedListFilters(params: SharedListFilterSearch) {
        const resolved = this._resolveLink(params.token);

        if (resolved.kind === "tracking") {
            if (params.mediaType !== resolved.mediaType) throw notFound();
            return this.mediaRegistry.get(resolved.mediaType).getSearchListFilters(resolved.owner.id, params.query, params.field);
        }

        if (resolved.kind === "dynamic") {
            return searchDynamicListFilters(resolved.owner.id, resolved.view.spec, {
                field: params.field,
                query: params.query,
                mediaType: params.mediaType,
            });
        }

        if (!resolved.collection.mediaTypes.includes(params.mediaType)) return [];

        return this.collectionsRepository.searchCollectionFilters({
            field: params.field,
            query: params.query,
            mediaType: params.mediaType,
            collectionId: resolved.collection.id,
        });
    }

    private _assertOwnerTarget(userId: number, target: SharedLinkTarget) {
        if (target.targetKind === "tracking") {
            if (!resolveMediaTypeActive(getOwnerMediaSettings(userId), target.mediaType)) {
                throw new FormattedError("Activate this media list before sharing it.");
            }
            return;
        }

        if (target.targetKind === "dynamic") {
            dynamicListsRepository.get(userId, target.dynamicListId);
            return;
        }

        const collection = this.collectionsRepository.getCollectionById(target.collectionId);
        if (!collection || collection.ownerId !== userId) {
            throw new FormattedError("Collection not found.");
        }
    }

    private _resolveLink(token: string) {
        const link = getDbClient()
            .select({ ...linkSelection, ownerName: user.name, userId: sharedLinks.userId })
            .from(sharedLinks)
            .innerJoin(user, eq(user.id, sharedLinks.userId))
            .where(eq(sharedLinks.token, token))
            .get();

        if (!link) throw notFound();

        if (link.targetKind === "tracking") {
            const mediaType = link.mediaType!;
            if (!resolveMediaTypeActive(getOwnerMediaSettings(link.userId), mediaType)) throw notFound();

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
                view: dynamicListsRepository.get(link.userId, link.dynamicListId!),
                activeMediaTypes: getActiveMediaTypes(getOwnerMediaSettings(link.userId)),
            };
        }

        const collection = this.collectionsRepository.getCollectionById(link.collectionId!);
        if (!collection) throw notFound();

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
    }
}
