import {and, eq, isNotNull} from "drizzle-orm";
import {getDbClient} from "@/server/database/async-storage";
import {collections, dynamicLists} from "@/server/database/schema";
import type {ProfilePinItem} from "@/shared/schemas/media-lists.schema";


export const pinSources = {
    dynamic: {
        table: dynamicLists,
        ownerId: dynamicLists.userId,
    },
    collection: {
        table: collections,
        ownerId: collections.ownerId,
    },
};


export const getOwn = (userId: number) => {
    return Object.entries(pinSources)
        .flatMap(([kind, { table, ownerId }]) => getDbClient()
            .select({ id: table.id, position: table.profilePosition })
            .from(table)
            .where(and(eq(ownerId, userId), isNotNull(table.profilePosition))).all()
            .map(item => ({ ...item, kind: kind as ProfilePinItem["kind"], position: item.position! })))
        .sort((a, b) => a.position - b.position);
};
