import {and, eq, inArray} from "drizzle-orm";
import type {MediaType} from "@/shared/utils/enums";
import {mediaTags} from "@/server/database/schema";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {getDbClient} from "@/server/database/async-storage";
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
