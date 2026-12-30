import {and, asc, eq, gt, sql} from "drizzle-orm";
import {MCP_RESOURCE} from "@/server/mcp/config";
import {getDbClient} from "@/server/database/async-storage";
import {mcpRevocation, oauthClient, oauthConsent, session, user} from "@/server/database/schema";


// Signature, issuer, audience and expiry are checked by better-auth first
export const getMcpAccess = (accessTokenClaims: Record<string, unknown>) => {
    const userId = Number(accessTokenClaims.sub);
    const clientId = accessTokenClaims.client_id;
    const sessionId = Number(accessTokenClaims.sid);

    if (!Number.isSafeInteger(userId)
        || userId <= 0
        || typeof clientId !== "string"
        || !Number.isSafeInteger(sessionId) || sessionId <= 0
        || typeof accessTokenClaims.mylistsIssuedAt !== "number" || typeof accessTokenClaims.scope !== "string"
    ) return null;

    const grant = getDbClient()
        .select({
            role: user.role,
            username: user.name,
            scopes: oauthConsent.scopes,
            disabled: oauthClient.disabled,
            resources: oauthConsent.resources,
            revokedAt: mcpRevocation.revokedAt,
        })
        .from(oauthConsent)
        .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
        .innerJoin(user, eq(user.id, oauthConsent.userId))
        .innerJoin(session, and(
            eq(session.id, sessionId),
            gt(session.expiresAt, new Date()),
            eq(session.userId, oauthConsent.userId),
        ))
        .leftJoin(mcpRevocation, and(
            eq(mcpRevocation.userId, oauthConsent.userId),
            eq(mcpRevocation.clientId, oauthConsent.clientId),
        )).where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId)))
        .get();

    if (!grant
        || grant.disabled
        || !grant.resources?.includes(MCP_RESOURCE)
        || (grant.revokedAt !== null && accessTokenClaims.mylistsIssuedAt <= grant.revokedAt)
    ) return null;

    const consentedScopes = new Set(grant.scopes);
    const scopes = new Set(accessTokenClaims.scope.split(" ").filter((scope) => consentedScopes.has(scope)));

    return {
        userId,
        scopes,
        role: grant.role,
        username: grant.username,
    };
};


export const getMcpConnectedUsers = () => {
    return getDbClient()
        .selectDistinct({
            id: user.id,
            name: user.name,
            image: user.image,
        })
        .from(oauthConsent)
        .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
        .innerJoin(user, eq(user.id, oauthConsent.userId))
        .where(and(
            sql`COALESCE(${oauthClient.disabled}, 0) = 0`,
            sql`exists (SELECT 1 FROM json_each(${oauthConsent.resources}) WHERE value = ${MCP_RESOURCE})`,
        ))
        .orderBy(asc(user.name))
        .all();
};


export const getMcpConnections = (userId: number) => {
    return getDbClient()
        .select({
            name: oauthClient.name,
            scopes: oauthConsent.scopes,
            clientId: oauthConsent.clientId,
            createdAt: oauthConsent.createdAt,
        })
        .from(oauthConsent)
        .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
        .where(eq(oauthConsent.userId, userId))
        .all();
};
