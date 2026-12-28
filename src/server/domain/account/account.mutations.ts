import {and, count, eq, inArray, sql, type SQL} from "drizzle-orm";
import {collectionLikes, collections, user} from "@/server/database/schema";
import {getDbClient, withTransaction} from "@/server/database/async-storage";
import {type CacheManager, getCacheManager} from "@/server/core/cache/cache-manager";
import * as inactiveAccountMutations from "@/server/domain/account/inactive-account.mutations";


type DeleteUserAccountPayload =
    | { type: "manual"; userId: number }
    | { type: "inactive"; userId: number; lifecycleId: number; username: string };


const LAST_SEEN_CACHE_KEY = "lastSeen";
const UPDATE_THRESHOLD_MS = 5 * 60 * 1000;


const deleteUserAccounts = (where: SQL) => {
    return withTransaction((tx) => {
        const usersToDelete = tx
            .select({ id: user.id })
            .from(user)
            .where(where);

        const removedLikes = inArray(collectionLikes.userId, usersToDelete);

        const affectedCollections = tx
            .select({ id: collectionLikes.collectionId })
            .from(collectionLikes)
            .where(removedLikes);

        const removedLikeCount = tx
            .select({ count: count() })
            .from(collectionLikes)
            .where(and(removedLikes, eq(collectionLikes.collectionId, collections.id)));

        // Update cached counts while the users' like records still exist.
        tx.update(collections)
            .set({ likeCount: sql`${collections.likeCount} - (${removedLikeCount})` })
            .where(inArray(collections.id, affectedCollections))
            .run();

        return tx.delete(user)
            .where(where)
            .returning({ id: user.id })
            .all()
            .length;
    });
};


export const updateUserLastSeen = async (userId: number, cacheManager: CacheManager = getCacheManager()) => {
    const cacheKey = `${LAST_SEEN_CACHE_KEY}:${userId}`;
    if (await cacheManager.get(cacheKey)) return;
    await cacheManager.set(cacheKey, true, UPDATE_THRESHOLD_MS);

    getDbClient()
        .update(user)
        .set({ updatedAt: sql`datetime('now')` })
        .where(eq(user.id, userId))
        .run();
};


export type UserSettingsUpdate = Partial<typeof user.$inferInsert>;


export const updateUserSettings = (userId: number, payload: UserSettingsUpdate) => {
    getDbClient()
        .update(user)
        .set(payload)
        .where(eq(user.id, userId))
        .run();
};


export const updateShowOnboarding = (userId: number) => {
    getDbClient()
        .update(user)
        .set({ showOnboarding: false })
        .where(eq(user.id, userId))
        .run();
};


export const updateFeatureFlag = (userId: number) => {
    getDbClient()
        .update(user)
        .set({ showUpdateModal: false })
        .where(eq(user.id, userId))
        .run();
};


export const deleteNonActivatedOldUsers = () => {
    // Use the same cutoff for the like-count adjustment and user deletion.
    const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    return deleteUserAccounts(and(
        eq(user.emailVerified, false),
        sql`${user.createdAt} < datetime(${cutoff})`,
    )!);
};


export const deleteUserAccount = (payload: DeleteUserAccountPayload) => {
    return withTransaction(() => {
        if (payload.type === "inactive") {
            const markedDeleted = inactiveAccountMutations.markAsDeleted(payload.lifecycleId, payload.userId, payload.username);
            if (!markedDeleted) return false;
        }

        const deletedCount = deleteUserAccounts(eq(user.id, payload.userId));
        if (deletedCount === 0) return false;

        if (payload.type === "manual") {
            inactiveAccountMutations.deleteRowsForUser(payload.userId);
        }

        return true;
    });
};
