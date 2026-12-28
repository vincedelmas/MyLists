import {and, asc, eq} from "drizzle-orm";
import {mediaTags} from "@/server/database/schema";
import {MediaType, TagAction} from "@/shared/utils/enums";
import type {Tag} from "@/shared/types/media-common.types";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {getDbClient, withTransaction} from "@/server/database/async-storage";
import type {AnyServerMediaDefinition} from "@/server/media-definitions/media.definition";
import * as dynamicListMutations from "@/server/domain/dynamic-lists/dynamic-lists.mutations";


export const getMediaTagNames = (mediaType: MediaType, userId: number) => {
    return getDbClient()
        .select({ name: mediaTags.name })
        .from(mediaTags)
        .where(and(eq(mediaTags.userId, userId), eq(mediaTags.mediaType, mediaType)))
        .orderBy(asc(mediaTags.name))
        .all();
};


export const createMediaTagQueries = (definition: AnyServerMediaDefinition) => {
    const { identity: { mediaType }, repository: { tables: { listTable, tagTable } } } = definition;

    return {
        async getTagNames(userId: number) {
            return getMediaTagNames(mediaType, userId);
        },

        editUserTag(userId: number, tag: Tag, action: TagAction, mediaId?: number) {
            return withTransaction(() => {
                const db = getDbClient();
                const owner = and(eq(mediaTags.userId, userId), eq(mediaTags.mediaType, mediaType));

                const listEntry = mediaId === undefined
                    ? undefined
                    : db.select({ id: listTable.id })
                        .from(listTable)
                        .where(and(eq(listTable.userId, userId), eq(listTable.mediaId, mediaId)))
                        .get();

                if (mediaId !== undefined && !listEntry) {
                    throw rpcErrors.BAD_REQUEST({ message: "Media not in your list" });
                }

                if (action === TagAction.ADD) {
                    let identity = db
                        .select()
                        .from(mediaTags)
                        .where(and(owner, eq(mediaTags.name, tag.name)))
                        .get();

                    if (!identity) {
                        identity = db
                            .insert(mediaTags)
                            .values({ userId, mediaType, name: tag.name })
                            .returning()
                            .get()!;
                    }
                    if (listEntry) {
                        db.insert(tagTable)
                            .values({ listId: listEntry.id, tagId: identity.id })
                            .run();
                    }

                    return { name: identity.name } satisfies Tag;
                }

                if (action === TagAction.RENAME) {
                    const existing = db
                        .select({ id: mediaTags.id })
                        .from(mediaTags)
                        .where(and(owner, eq(mediaTags.name, tag.name)))
                        .get();

                    if (existing) {
                        throw rpcErrors.BAD_REQUEST({ message: "A tag with this name already exists." });
                    }

                    const renamed = db
                        .update(mediaTags)
                        .set({ name: tag.name })
                        .where(and(owner, eq(mediaTags.name, tag.oldName!)))
                        .returning({ name: mediaTags.name })
                        .get();

                    if (renamed) {
                        dynamicListMutations.syncTagName(userId, mediaType, tag.oldName!, tag.name);
                    }

                    return renamed;
                }

                const identity = db
                    .select({ id: mediaTags.id, name: mediaTags.name })
                    .from(mediaTags)
                    .where(and(owner, eq(mediaTags.name, tag.name)))
                    .get();

                if (!identity) return;

                if (action === TagAction.DELETE_ONE) {
                    db.delete(tagTable)
                        .where(and(
                            eq(tagTable.tagId, identity.id),
                            eq(tagTable.listId, listEntry!.id),
                        )).run();
                }
                else {
                    db.delete(mediaTags)
                        .where(eq(mediaTags.id, identity.id))
                        .run();

                    dynamicListMutations.syncTagName(userId, mediaType, identity.name);
                }
            });
        },
    };
};
