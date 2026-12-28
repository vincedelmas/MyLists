import {and, eq, sql} from "drizzle-orm";
import {getDbClient, withTransaction} from "@/server/database/async-storage";
import {mcpRevocation, oauthAccessToken, oauthConsent, oauthRefreshToken, verification} from "@/server/database/schema";


export const revokeMcpConnection = (userId: number, clientId: string) => {
    withTransaction(() => {
        const db = getDbClient();

        const grant = db
            .select({ id: oauthConsent.id })
            .from(oauthConsent)
            .where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId)))
            .get();

        if (!grant) return;

        const revokedAt = Date.now();

        db.insert(mcpRevocation)
            .values({ userId, clientId, revokedAt })
            .onConflictDoUpdate({
                target: [mcpRevocation.userId, mcpRevocation.clientId],
                set: { revokedAt },
            }).run();

        db.delete(oauthAccessToken)
            .where(and(eq(oauthAccessToken.userId, userId), eq(oauthAccessToken.clientId, clientId)))
            .run();

        db.delete(oauthRefreshToken)
            .where(and(eq(oauthRefreshToken.userId, userId), eq(oauthRefreshToken.clientId, clientId)))
            .run();

        const authorization = sql`CASE WHEN json_valid(${verification.value}) THEN ${verification.value} ELSE '{}' END`;
        db.delete(verification)
            .where(and(
                sql`json_extract(${authorization}, '$.type') = 'authorization_code'`,
                sql`CAST(json_extract(${authorization}, '$.userId') AS TEXT) = ${String(userId)}`,
                sql`json_extract(${authorization}, '$.query.client_id') = ${clientId}`,
            )).run();

        db.delete(oauthConsent)
            .where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId)))
            .run();
    });
};
