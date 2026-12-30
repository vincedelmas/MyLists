import {uniqueBy} from "@/shared/utils/arrays-objects";
import {toItemKey} from "@/shared/utils/media/item-key";
import {and, count, eq, inArray, sql} from "drizzle-orm";
import {MediaType, PrivacyType} from "@/shared/utils/enums";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {getMediaModule} from "@/server/domain/media/media.registries";
import type {CollectionItemInput} from "@/shared/types/collections.types";
import {createCollectionSchema} from "@/shared/schemas/collections.schema";
import {getDbClient, withTransaction} from "@/server/database/async-storage";
import * as collectionReads from "@/server/domain/collections/collections.reads";
import {collectionItems, collectionLikes, collections} from "@/server/database/schema";
import {type Actor, type CollectionAction, collectionPolicy, decideCollection} from "@/server/authorization";


const assertMediaExists = (mediaType: MediaType, mediaIds: number[]) => {
    const { mediaTable } = getMediaModule(mediaType).definition.persistence.tables;

    const result = getDbClient()
        .select({ count: count() })
        .from(mediaTable)
        .where(inArray(mediaTable.id, mediaIds))
        .get()!;

    if (result.count !== mediaIds.length) {
        throw rpcErrors.BAD_REQUEST({ message: "One or more selected media items could not be found." });
    }
};


const assertAction = (collection: Parameters<typeof collectionPolicy.decide>[2], actor: Actor, action: CollectionAction, message: string) => {
    if (!collectionPolicy.decide(actor, action, collection).allowed) {
        throw rpcErrors.BAD_REQUEST({ message });
    }
};


const insertCollectionRow = (values: typeof collections.$inferInsert) => {
    return getDbClient()
        .insert(collections)
        .values(values)
        .returning({ id: collections.id })
        .get().id;
};


const replaceCollectionItems = (collectionId: number, items: (typeof collectionItems.$inferInsert)[]) => {
    const idsByType = new Map<MediaType, number[]>();

    for (const item of items) {
        const ids = idsByType.get(item.mediaType) ?? [];
        ids.push(item.mediaId);
        idsByType.set(item.mediaType, ids);
    }

    for (const [mediaType, mediaIds] of idsByType) {
        assertMediaExists(mediaType, mediaIds);
    }

    getDbClient()
        .delete(collectionItems)
        .where(eq(collectionItems.collectionId, collectionId))
        .run();

    if (items.length === 0) return;

    getDbClient()
        .insert(collectionItems)
        .values(items)
        .run();
};


export const recordView = (collectionId: number, actor: Actor) => {
    collectionReads.getAuthorized(collectionId, "read", actor);
    getDbClient()
        .update(collections)
        .set({ viewCount: sql`${collections.viewCount} + 1` })
        .where(eq(collections.id, collectionId))
        .run();
};


export const addMedia = (params: { actor: Actor; mediaId: number; mediaType: MediaType; collectionId: number }) => {
    return withTransaction(() => {
        const collection = collectionReads.getById(params.collectionId);
        if (!collection) {
            throw rpcErrors.BAD_REQUEST({ message: "Unauthorized to update this collection." });
        }

        assertAction(collection, params.actor, "addItem", "Unauthorized to update this collection.");
        assertMediaExists(params.mediaType, [params.mediaId]);

        const nextOrderIndex = collectionReads.getMaxItemOrder(params.collectionId) + 1;
        getDbClient()
            .insert(collectionItems)
            .values({
                annotation: null,
                mediaId: params.mediaId,
                orderIndex: nextOrderIndex,
                mediaType: params.mediaType,
                collectionId: params.collectionId,
            })
            .onConflictDoNothing()
            .run();

        return { ownerId: collection.ownerId };
    });
};


export const deleteItemAndReindex = (collectionId: number, mediaId: number, mediaType: MediaType) => {
    getDbClient()
        .delete(collectionItems)
        .where(and(
            eq(collectionItems.mediaId, mediaId),
            eq(collectionItems.mediaType, mediaType),
            eq(collectionItems.collectionId, collectionId),
        ))
        .run();

    // Move ranks down in order so the unique order index never collides.
    for (const [index, item] of collectionReads.getItems(collectionId).entries()) {
        const orderIndex = index + 1;
        if (item.orderIndex === orderIndex) continue;

        getDbClient()
            .update(collectionItems)
            .set({ orderIndex })
            .where(eq(collectionItems.id, item.id))
            .run();
    }
};


export const removeMedia = (params: { actor: Actor; mediaId: number; mediaType: MediaType; collectionId: number }) => {
    return withTransaction(() => {
        const collection = collectionReads.getById(params.collectionId);
        if (!collection) {
            throw rpcErrors.BAD_REQUEST({ message: "Unauthorized to update this collection." });
        }

        assertAction(collection, params.actor, "removeItem", "Unauthorized to update this collection.");

        if (collection.itemsCount <= 1) {
            throw rpcErrors.BAD_REQUEST({ message: "A collection must contain at least one item." });
        }

        deleteItemAndReindex(params.collectionId, params.mediaId, params.mediaType);
    });
};


export const create = (params: {
    title: string;
    ownerId: number;
    ordered: boolean;
    privacy: PrivacyType;
    description?: string | null;
    items: CollectionItemInput[];
}) => {
    return withTransaction(() => {
        const { items, ...collectionData } = params;
        const uniqueItems = uniqueBy(items, toItemKey);

        const collectionId = insertCollectionRow({ ...collectionData });
        replaceCollectionItems(collectionId, uniqueItems.map((item, index) => ({
            collectionId,
            mediaId: item.mediaId,
            orderIndex: index + 1,
            mediaType: item.mediaType,
            annotation: item.annotation ?? null,
        })));

        return collectionId;
    });
};


export const update = (params: {
    actor: Actor;
    title: string;
    ordered: boolean;
    privacy: PrivacyType;
    collectionId: number;
    description?: string | null;
    items: CollectionItemInput[];
}) => {
    return withTransaction(() => {
        const collection = collectionReads.getById(params.collectionId);
        if (!collection) throw rpcErrors.NOT_FOUND();

        assertAction(collection, params.actor, "edit", "Unauthorized to update this collection.");

        const uniqueItems = uniqueBy(params.items, toItemKey);
        const isOwner = params.actor.kind === "user" && params.actor.id === collection.ownerId;
        
        getDbClient()
            .update(collections)
            .set({
                title: params.title,
                ordered: params.ordered,
                description: params.description ?? null,
                privacy: isOwner ? params.privacy : collection.privacy,
                updatedAt: sql`datetime('now')`,
            })
            .where(eq(collections.id, params.collectionId))
            .run();

        replaceCollectionItems(params.collectionId, uniqueItems.map((item, index) => ({
            mediaId: item.mediaId,
            orderIndex: index + 1,
            mediaType: item.mediaType,
            collectionId: params.collectionId,
            annotation: item.annotation ?? null,
        })));

        return { ownerId: collection.ownerId };
    });
};


export const remove = (collectionId: number, actor: Actor) => {
    return withTransaction(() => {
        const collection = collectionReads.getById(collectionId);
        if (!collection) throw rpcErrors.NOT_FOUND();

        assertAction(collection, actor, "delete", "Unauthorized to delete this collection.");

        getDbClient()
            .delete(collections)
            .where(eq(collections.id, collectionId))
            .run();
    });
};


export const toggleLike = (collectionId: number, actor: Actor) => {
    return withTransaction(() => {
        const collection = collectionReads.getById(collectionId);
        if (!collection) throw rpcErrors.NOT_FOUND();
        if (actor.kind === "anonymous") throw rpcErrors.BAD_REQUEST({ message: "Unauthorized to like this collection." });

        const decision = decideCollection(actor, "like", collection);
        if (!decision.allowed) throw rpcErrors.PROFILE_ACCESS_DENIED({ data: { visibility: "private" } });

        const existingLike = collectionReads.findLiked(actor.id, collectionId);

        if (existingLike) {
            getDbClient()
                .delete(collectionLikes)
                .where(eq(collectionLikes.id, existingLike.id))
                .run();

            const likeCount = getDbClient()
                .update(collections)
                .set({
                    likeCount: sql`CASE WHEN ${collections.likeCount} > 0 THEN ${collections.likeCount} - 1 ELSE 0 END`,
                })
                .where(eq(collections.id, collectionId))
                .returning({ likeCount: collections.likeCount })
                .get()!.likeCount;

            return {
                isLiked: false,
                ownerId: collection.ownerId,
                likeCount,
            };
        }

        getDbClient()
            .insert(collectionLikes)
            .values({ userId: actor.id, collectionId })
            .run();

        const likeCount = getDbClient()
            .update(collections)
            .set({ likeCount: sql`${collections.likeCount} + 1` })
            .where(eq(collections.id, collectionId))
            .returning({ likeCount: collections.likeCount })
            .get()!.likeCount;

        return {
            isLiked: true,
            ownerId: collection.ownerId,
            likeCount,
        };
    });
};


export const copy = (collectionId: number, actor: Actor) => {
    return withTransaction(() => {
        const collection = collectionReads.getById(collectionId);
        if (!collection) throw rpcErrors.NOT_FOUND();
        if (actor.kind === "anonymous") throw rpcErrors.BAD_REQUEST({ message: "Unauthorized to copy this collection." });

        const decision = decideCollection(actor, "copy", collection);
        if (!decision.allowed) throw rpcErrors.PROFILE_ACCESS_DENIED({ data: { visibility: "private" } });

        const items = collectionReads.getItems(collectionId);
        const createdId = insertCollectionRow({
            ownerId: actor.id,
            ordered: collection.ordered,
            privacy: PrivacyType.PRIVATE,
            description: collection.description,
            title: `Copy of ${collection.title}`.slice(0, createCollectionSchema.shape.title.maxLength!),
        });

        if (items.length > 0) {
            replaceCollectionItems(createdId, items.map((item) => ({
                mediaId: item.mediaId,
                collectionId: createdId,
                mediaType: item.mediaType,
                annotation: item.annotation,
                orderIndex: item.orderIndex,
            })));
        }

        getDbClient()
            .update(collections)
            .set({ copiedCount: sql`${collections.copiedCount} + 1` })
            .where(eq(collections.id, collectionId))
            .run();

        return { id: createdId };
    });
};
