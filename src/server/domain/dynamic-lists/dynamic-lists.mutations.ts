import {and, eq} from "drizzle-orm";
import type {MediaType} from "@/shared/utils/enums";
import {dynamicLists} from "@/server/database/schema";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import type {DynamicListSpec} from "@/shared/schemas/dynamic-lists.schema";
import {getDbClient, withTransaction} from "@/server/database/async-storage";
import {assertDynamicListTagsOwned} from "./dynamic-list-tags";


export const create = (userId: number, spec: DynamicListSpec) => {
    return withTransaction(() => {
        assertDynamicListTagsOwned(userId, [spec]);
        return getDbClient()
            .insert(dynamicLists)
            .values({ userId, spec })
            .returning({ id: dynamicLists.id })
            .get();
    });
};


export const update = (userId: number, id: number, spec: DynamicListSpec) => {
    return withTransaction(() => {
        assertDynamicListTagsOwned(userId, [spec]);
        const result = getDbClient()
            .update(dynamicLists)
            .set({
                spec,
                updatedAt: new Date().toISOString(),
            })
            .where(and(eq(dynamicLists.userId, userId), eq(dynamicLists.id, id)))
            .returning({ id: dynamicLists.id })
            .get();

        if (!result) {
            throw rpcErrors.BAD_REQUEST({ message: "Dynamic list not found." });
        }

        return result;
    });
};


export const remove = (userId: number, id: number) => {
    const result = getDbClient()
        .delete(dynamicLists)
        .where(and(eq(dynamicLists.userId, userId), eq(dynamicLists.id, id)))
        .returning({ id: dynamicLists.id })
        .get();

    if (!result) {
        throw rpcErrors.BAD_REQUEST({ message: "Dynamic list not found." });
    }
};


// Called inside tag rename/delete transactions since JSON tag references can't use foreign-key cascades
export const syncTagName = (userId: number, mediaType: MediaType, oldName: string, newName?: string) => {
    const db = getDbClient();
    const lists = db
        .select({ id: dynamicLists.id, spec: dynamicLists.spec })
        .from(dynamicLists)
        .where(eq(dynamicLists.userId, userId))
        .all();

    for (const { id, spec } of lists) {
        const entry = spec.filters.mediaFilters?.[mediaType];
        if (!entry?.tags?.includes(oldName)) continue;

        const nextTags = [...new Set(entry.tags.flatMap(name => (name === oldName ? (newName ? [newName] : []) : [name])))];
        const { tags: _oldTags, tagsMatch, ...restEntry } = entry;
        const nextEntry = {
            ...restEntry,
            ...(nextTags.length > 0 && { tags: nextTags }),
            ...(nextTags.length > 0 && tagsMatch === "all" && { tagsMatch }),
        };

        const nextMediaFilters = { ...spec.filters.mediaFilters };
        if (Object.keys(nextEntry).length > 0) {
            nextMediaFilters[mediaType] = nextEntry;
        }
        else {
            delete nextMediaFilters[mediaType];
        }

        const { mediaFilters: _oldMediaFilters, ...restFilters } = spec.filters;
        const nextSpec: DynamicListSpec = {
            ...spec,
            filters: {
                ...restFilters,
                ...(Object.keys(nextMediaFilters).length > 0 && { mediaFilters: nextMediaFilters }),
            },
        };

        db.update(dynamicLists)
            .set({ spec: nextSpec, updatedAt: new Date().toISOString() })
            .where(eq(dynamicLists.id, id))
            .run();
    }
};
