import {and, count, eq, inArray, sql, type SQL} from "drizzle-orm";
import {getDbClient, withTransaction} from "@/lib/server/database/async-storage";
import {account, collectionLikes, collections, user, userMediaSettings} from "@/lib/server/database/schema";


const orderByMediaType = sql`
    CASE ${userMediaSettings.mediaType}
        WHEN 'series' THEN 1
        WHEN 'anime' THEN 2
        WHEN 'movies' THEN 3
        WHEN 'books' THEN 4
        WHEN 'games' THEN 5
        WHEN 'manga' THEN 6
        ELSE 7
    END
`;


export class AccountRepository {
    static async deleteNonActivatedOldUsers() {
        // Use the same cutoff for the like-count adjustment and user deletion.
        const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
        return this._deleteUserAccounts(and(
            eq(user.emailVerified, false),
            sql`${user.createdAt} < datetime(${cutoff})`,
        )!);
    }

    static async updateUserLastSeen(userId: number) {
        await getDbClient()
            .update(user)
            .set({ updatedAt: sql`datetime('now')` })
            .where(eq(user.id, userId));
    }

    static findUserByName(name: string) {
        return getDbClient()
            .select()
            .from(user)
            .where(eq(user.name, name))
            .get();
    }

    static getAccountSecurity(userId: number) {
        const accounts = getDbClient()
            .select({
                password: account.password,
                provider: account.providerId,
            })
            .from(account)
            .where(eq(account.userId, userId))
            .all();

        return {
            hasPassword: accounts.some(({ provider, password }) => provider === "credential" && !!password),
            providers: [...new Set(accounts.flatMap(({ provider }) => provider === "google" || provider === "github" ? [provider] : []))],
        };
    }

    static async getMinimalUserSettings(userId: number) {
        return getDbClient()
            .select({
                active: userMediaSettings.active,
                mediaType: userMediaSettings.mediaType,
                releaseNotificationsEnabled: userMediaSettings.releaseNotificationsEnabled,
            })
            .from(userMediaSettings)
            .where(eq(userMediaSettings.userId, userId))
            .orderBy(orderByMediaType);
    }

    static updateUserSettings(userId: number, payload: Partial<typeof user.$inferInsert>) {
        getDbClient()
            .update(user)
            .set(payload)
            .where(eq(user.id, userId)).run();
    }

    static async updateFeatureFlag(userId: number) {
        await getDbClient()
            .update(user)
            .set({ showUpdateModal: false })
            .where(eq(user.id, userId));
    }

    static deleteUserAccount(userId: number) {
        this._deleteUserAccounts(eq(user.id, userId));
    }

    static async findByUsername(username: string) {
        return this._findWithMediaSettings(eq(user.name, username), orderByMediaType) ?? null;
    }

    static async updateShowOnboarding(userId: number) {
        await getDbClient()
            .update(user)
            .set({ showOnboarding: false })
            .where(eq(user.id, userId));
    }

    static findById(userId: number) {
        return this._findWithMediaSettings(eq(user.id, userId));
    }

    private static _findWithMediaSettings(where: SQL, orderBy?: SQL) {
        const query = getDbClient()
            .select({
                user,
                settings: userMediaSettings,
            }).from(user)
            .leftJoin(userMediaSettings, eq(userMediaSettings.userId, user.id))
            .where(where)
            .$dynamic();

        const rows = (orderBy ? query.orderBy(orderBy) : query).all();
        if (!rows.length) return undefined;

        return {
            ...rows[0].user,
            userMediaSettings: rows.flatMap(({ settings }) => settings ? [settings] : []),
        };
    }

    private static _deleteUserAccounts(where: SQL) {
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
    }
}
