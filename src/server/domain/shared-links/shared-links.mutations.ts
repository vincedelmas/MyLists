import {and, eq} from "drizzle-orm";
import {randomBytes} from "node:crypto";
import {sharedLinks} from "@/server/database/schema";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import * as accountReads from "@/server/domain/account/account.reads";
import type {SharedLinkTarget} from "@/shared/schemas/shared-links.schema";
import {resolveMediaTypeActive} from "@/shared/utils/media/list-activation";
import {getDbClient, withTransaction} from "@/server/database/async-storage";
import * as collectionReads from "@/server/domain/collections/collections.reads";
import * as sharedLinkReads from "@/server/domain/shared-links/shared-links.reads";
import * as dynamicListReads from "@/server/domain/dynamic-lists/dynamic-lists.reads";


const assertOwnerTarget = (userId: number, target: SharedLinkTarget) => {
    if (target.targetKind === "tracking") {
        if (!resolveMediaTypeActive(accountReads.getMinimalUserSettings(userId), target.mediaType)) {
            throw rpcErrors.BAD_REQUEST({ message: "Activate this media list before sharing it." });
        }
        return;
    }

    if (target.targetKind === "dynamic") {
        dynamicListReads.get(userId, target.dynamicListId);
        return;
    }

    const collection = collectionReads.getById(target.collectionId);
    if (!collection || collection.ownerId !== userId) {
        throw rpcErrors.BAD_REQUEST({ message: "Collection not found." });
    }
};


export const enable = (userId: number, target: SharedLinkTarget) => {
    return withTransaction(() => {
        assertOwnerTarget(userId, target);

        const db = getDbClient();
        const existing = db
            .select(sharedLinkReads.linkSelection)
            .from(sharedLinks)
            .where(sharedLinkReads.targetCondition(userId, target))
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
            })
            .returning(sharedLinkReads.linkSelection)
            .get();
    });
};


export const revoke = (userId: number, id: number) => {
    const deleted = getDbClient()
        .delete(sharedLinks)
        .where(and(eq(sharedLinks.id, id), eq(sharedLinks.userId, userId)))
        .returning({ id: sharedLinks.id })
        .get();

    if (!deleted) {
        throw rpcErrors.BAD_REQUEST({ message: "Shared link not found." });
    }
};
