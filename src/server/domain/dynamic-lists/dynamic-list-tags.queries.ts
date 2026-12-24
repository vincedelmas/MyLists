import {and, eq, inArray} from "drizzle-orm";
import type {MediaType} from "@/shared/utils/enums";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {getDbClient} from "@/server/database/async-storage";
import {dynamicLists, mediaTags} from "@/server/database/schema";
import type {DynamicListSpec} from "@/shared/schemas/dynamic-lists.schema";


export const assertDynamicListTagsOwned = (userId: number, specs: readonly DynamicListSpec[]) => {
    const references = specs.flatMap(spec => Object.entries(spec.filters.mediaFilters ?? {})
        .flatMap(([mediaType, entry]) => (entry?.tags ?? []).map(name => ({ mediaType: mediaType as MediaType, name }))));

    if (!references.length) return;

    const owned = getDbClient()
        .select({ name: mediaTags.name, mediaType: mediaTags.mediaType })
        .from(mediaTags)
        .where(and(
            eq(mediaTags.userId, userId),
            inArray(mediaTags.name, [...new Set(references.map(ref => ref.name))]),
        ))
        .all();

    const ownedSet = new Set(owned.map(tag => `${tag.mediaType}\0${tag.name}`));

    if (references.some(ref => !ownedSet.has(`${ref.mediaType}\0${ref.name}`))) {
        throw rpcErrors.BAD_REQUEST({ message: "Choose tags from your own tracking list for this media type." });
    }
};


// Called inside tag rename/delete transactions since JSON tag references can't use foreign-key cascades
export const syncDynamicListTagName = (userId: number, mediaType: MediaType, oldName: string, newName?: string) => {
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
