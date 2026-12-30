import {and, eq, sql, type SQL} from "drizzle-orm";
import {getDbClient} from "@/server/database/async-storage";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {account, user, userMediaSettings} from "@/server/database/schema";
import {ALL_MEDIA_TYPES} from "@/shared/media-definitions/definition.registry";


const orderByMediaType = sql`
    CASE ${userMediaSettings.mediaType}
        ${sql.join(ALL_MEDIA_TYPES.map((mt, idx) => sql`WHEN ${mt} THEN ${idx + 1}`), sql` `)}
        ELSE ${ALL_MEDIA_TYPES.length + 1}
    END
`;


const findWithMediaSettings = (where: SQL, orderBy?: SQL) => {
    const query = getDbClient()
        .select({
            user,
            settings: userMediaSettings,
        })
        .from(user)
        .leftJoin(userMediaSettings, eq(userMediaSettings.userId, user.id))
        .where(where)
        .$dynamic();

    const rows = (orderBy ? query.orderBy(orderBy) : query).all();
    if (!rows.length) return undefined;

    return {
        ...rows[0].user,
        userMediaSettings: rows.flatMap(({ settings }) => settings ? [settings] : []),
    };
};


export const assertUsernameAvailable = (name: string) => {
    const existing = getDbClient()
        .select({ id: user.id })
        .from(user)
        .where(eq(user.name, name))
        .get();

    if (existing) {
        throw rpcErrors.VALIDATION_ERROR({
            data: { field: "username" },
            message: "Invalid username. Please select another one.",
        });
    }
};


export const getAccountSecurity = (userId: number) => {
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
};


export const getActiveMediaTypes = (userId: number) => {
    return getDbClient()
        .select({ mediaType: userMediaSettings.mediaType })
        .from(userMediaSettings)
        .where(and(eq(userMediaSettings.userId, userId), eq(userMediaSettings.active, true)))
        .all()
        .map((row) => row.mediaType);
};


export const getMinimalUserSettings = (userId: number) => {
    return getDbClient()
        .select({
            active: userMediaSettings.active,
            mediaType: userMediaSettings.mediaType,
            releaseNotificationsEnabled: userMediaSettings.releaseNotificationsEnabled,
        })
        .from(userMediaSettings)
        .where(eq(userMediaSettings.userId, userId))
        .orderBy(orderByMediaType)
        .all();
};


export const findByUsername = (username: string) => {
    return findWithMediaSettings(eq(user.name, username), orderByMediaType) ?? null;
};


export const findById = (userId: number) => {
    return findWithMediaSettings(eq(user.id, userId));
};
