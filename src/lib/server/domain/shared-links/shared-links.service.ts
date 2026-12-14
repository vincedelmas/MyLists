import {randomBytes} from "node:crypto";
import {notFound} from "@tanstack/react-router";
import {FormattedError} from "@/lib/utils/error-classes";
import {getMediaSortOptions} from "@/lib/utils/media/sorting";
import {withTransaction} from "@/lib/server/database/async-storage";
import type {MediaListArgs} from "@/lib/schemas/media-lists.schema";
import type {MediaBrowseFilters} from "@/lib/schemas/media-browse.schema";
import {mediaBrowseFiltersBaseSchema} from "@/lib/schemas/media-browse.schema";
import {MediaServiceRegistry} from "@/lib/server/domain/media/media.registries";
import type {DynamicListRuntimeFilters} from "@/lib/schemas/dynamic-lists.schema";
import type {MediaListDataByType} from "@/lib/server/domain/media/media-list.types";
import {CollectionsRepository} from "@/lib/server/domain/collections/collections.repository";
import {getActiveMediaTypes, resolveMediaTypeActive} from "@/lib/utils/media/list-activation";
import {dynamicListsRepository} from "@/lib/server/domain/dynamic-lists/dynamic-lists.repository";
import type {SharedLinkTarget, SharedListFilterSearch, SharedListSearch} from "@/lib/schemas/shared-links.schema";
import {SharedLinksRepository, type OwnSharedLink, type SharedLinkRecord} from "@/lib/server/domain/shared-links/shared-links.repository";
import {getDynamicListFilterOptions, getDynamicListResults, searchDynamicListFilters} from "@/lib/server/domain/dynamic-lists/dynamic-lists.queries";


const generateShareToken = () => randomBytes(24).toString("base64url");


const parseBrowseSortKey = (sorting?: string): MediaBrowseFilters["sorting"] => {
    if (!sorting) return undefined;
    const parsed = mediaBrowseFiltersBaseSchema.shape.sorting.safeParse(sorting);
    return parsed.success ? parsed.data : undefined;
};


export class SharedLinksService {
    constructor(
        private repository: typeof SharedLinksRepository,
        private collectionsRepository: typeof CollectionsRepository,
        private mediaRegistry: MediaServiceRegistry,
    ) {
    }

    getOwnLinks(userId: number): OwnSharedLink[] {
        return this.repository.getOwn(userId);
    }

    enableLink(userId: number, target: SharedLinkTarget): SharedLinkRecord {
        return withTransaction(() => {
            this._assertOwnerTarget(userId, target);

            const existing = this.repository.findByTarget(userId, target);
            if (existing) return existing;

            return this.repository.create(userId, target, generateShareToken());
        });
    }

    regenerateLink(userId: number, id: number): SharedLinkRecord {
        const updated = this.repository.regenerateById(userId, id, generateShareToken());
        if (!updated) {
            throw new FormattedError("Shared link not found.");
        }
        return updated;
    }

    revokeLink(userId: number, id: number) {
        const deleted = this.repository.deleteById(userId, id);
        if (!deleted) {
            throw new FormattedError("Shared link not found.");
        }
    }

    revokeAllLinks(userId: number) {
        this.repository.deleteAll(userId);
    }

    async getSharedList(token: string, filters: SharedListSearch, viewerId?: number) {
        const resolved = this._resolveLink(token);

        if (resolved.kind === "tracking") {
            const { display: _display, mediaType: _mediaType, ...listArgs } = filters;
            const args: MediaListArgs = { ...listArgs, hideCommon: undefined };

            const mediaService = this.mediaRegistry.get(resolved.mediaType);
            const results = await mediaService.getMediaList(viewerId, resolved.owner.id, args) as MediaListDataByType[typeof resolved.mediaType];

            return {
                results,
                kind: "tracking" as const,
                mediaType: resolved.mediaType,
                timeSpent: resolved.timeSpent,
                owner: { username: resolved.owner.username },
            };
        }

        if (resolved.kind === "dynamic") {
            const { page = 1, display: _display, sorting, ...rest } = filters;

            const runtimeFilters: DynamicListRuntimeFilters = {
                ...rest,
                hideCommon: undefined,
                sorting: parseBrowseSortKey(sorting),
            };

            const results = getDynamicListResults(resolved.owner.id, resolved.view.spec, {
                page,
                viewerId,
                filters: runtimeFilters,
            });

            return {
                results,
                view: resolved.view,
                kind: "dynamic" as const,
                activeMediaTypes: resolved.activeMediaTypes,
                owner: { username: resolved.owner.username },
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

        const collectionFilters: MediaBrowseFilters = {
            page: filters.page,
            sorting: validSort,
            search: filters.search,
            mediaType: filters.mediaType,
            mediaFilters: filters.mediaFilters,
            minReleaseYear: filters.minReleaseYear,
            maxReleaseYear: filters.maxReleaseYear,
        };

        const results = await this.collectionsRepository.getPaginatedCollectionItems(
            resolved.collection.id,
            resolved.collection.mediaTypes,
            collectionFilters,
            viewerId,
        );

        return {
            results,
            kind: "collection" as const,
            collection: resolved.collection,
            owner: { username: resolved.owner.username },
        };
    }

    async getSharedListFilters(token: string) {
        const resolved = this._resolveLink(token);

        if (resolved.kind === "tracking") {
            return this.mediaRegistry.get(resolved.mediaType).getListFilters(resolved.owner.id);
        }

        if (resolved.kind === "dynamic") {
            return getDynamicListFilterOptions(resolved.owner.id, resolved.view.spec);
        }

        return this.collectionsRepository.getCollectionFilterOptions(
            resolved.collection.id,
            resolved.collection.mediaTypes,
            undefined,
            undefined,
        );
    }

    async searchSharedListFilters(params: SharedListFilterSearch) {
        const resolved = this._resolveLink(params.token);

        if (resolved.kind === "tracking") {
            if (params.mediaType !== resolved.mediaType) {
                throw notFound();
            }

            return this.mediaRegistry.get(resolved.mediaType).getSearchListFilters(resolved.owner.id, params.query, params.field);
        }

        if (resolved.kind === "dynamic") {
            return searchDynamicListFilters(resolved.owner.id, resolved.view.spec, {
                field: params.field,
                query: params.query,
                mediaType: params.mediaType,
            });
        }

        if (!resolved.collection.mediaTypes.includes(params.mediaType)) {
            return [];
        }

        return this.collectionsRepository.searchCollectionFilters({
            field: params.field,
            query: params.query,
            mediaType: params.mediaType,
            collectionId: resolved.collection.id,
        }, undefined);
    }

    private _assertOwnerTarget(userId: number, target: SharedLinkTarget) {
        if (target.targetKind === "tracking") {
            const settings = this.repository.getOwnerMediaSettings(userId);
            if (!resolveMediaTypeActive(settings, target.mediaType)) {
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
        const link = this.repository.findByToken(token);
        if (!link) throw notFound();

        if (link.targetKind === "tracking") {
            const mediaType = link.mediaType!;
            const settings = this.repository.getOwnerMediaSettings(link.userId);
            if (!resolveMediaTypeActive(settings, mediaType)) {
                throw notFound();
            }

            return {
                mediaType,
                kind: "tracking" as const,
                owner: { id: link.userId, username: link.ownerName },
                timeSpent: settings.find(setting => setting.mediaType === mediaType)?.timeSpent ?? 0,
            };
        }

        if (link.targetKind === "dynamic") {
            const settings = this.repository.getOwnerMediaSettings(link.userId);

            let view;
            try {
                view = dynamicListsRepository.get(link.userId, link.dynamicListId!);
            }
            catch {
                throw notFound();
            }

            return {
                view,
                kind: "dynamic" as const,
                activeMediaTypes: getActiveMediaTypes(settings),
                owner: { id: link.userId, username: link.ownerName },
            };
        }

        const collection = this.collectionsRepository.getCollectionById(link.collectionId!);
        if (!collection) throw notFound();

        return {
            kind: "collection" as const,
            owner: {
                id: link.userId,
                username: link.ownerName,
            },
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
