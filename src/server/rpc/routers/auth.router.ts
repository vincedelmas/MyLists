import * as z from "zod";
import {serverEnv} from "@/server/env";
import {auth} from "@/server/core/auth/auth";
import {makeSignature} from "better-auth/crypto";
import {tokenSchema} from "@/shared/schemas/common.schema";
import * as accountReads from "@/server/domain/account/account.reads";
import {getGlobalCapabilities, toActor} from "@/server/authorization";
import {authedProcedure, publicProcedure} from "@/server/rpc/procedures";
import * as accountMutations from "@/server/domain/account/account.mutations";
import * as mcpReads from "@/server/mcp/mcp.reads";
import * as mcpMutations from "@/server/mcp/mcp.mutations";
import * as inactiveAccountReads from "@/server/domain/account/inactive-account.reads";
import {ApiProviderType, MediaType, PrivacyType, RatingSystemType} from "@/shared/utils/enums";


export interface CurrentUser {
    id: number;
    name: string;
    email: string;
    createdAt: Date;
    privacy: PrivacyType;
    image?: string | null;
    gridListView: boolean;
    emailVerified: boolean;
    showOnboarding: boolean;
    backgroundImage: string;
    showUpdateModal: boolean;
    hideAggregateRatings: boolean;
    ratingSystem: RatingSystemType;
    searchSelector: ApiProviderType;
    autoMoveCompletedTvToOnHold: boolean;
    settings: {
        active: boolean;
        mediaType: MediaType;
        releaseNotificationsEnabled: boolean;
    }[];
    capabilities: {
        editCatalog: boolean;
        enterAdminDashboard: boolean;
        manageFeatureRequests: boolean;
    };
}


export const authRouter = {
    getMethods: publicProcedure.handler(() => ({
        email: !!(serverEnv.ADMIN_MAIL_USERNAME && serverEnv.ADMIN_MAIL_PASSWORD),
        github: !!(serverEnv.GITHUB_CLIENT_ID && serverEnv.GITHUB_CLIENT_SECRET),
        google: !!(serverEnv.GOOGLE_CLIENT_ID && serverEnv.GOOGLE_CLIENT_SECRET),
    })),

    getCurrentUser: publicProcedure.handler(async ({ context }): Promise<CurrentUser | null> => {
        if (!context.reqHeaders) return null;

        const session = await auth.api.getSession({
            headers: context.reqHeaders,
            query: { disableCookieCache: true },
        });

        if (!session?.user) {
            return null;
        }

        const userId = Number(session.user.id);
        const actor = toActor({ id: userId, role: session.user.role });
        const settings = accountReads.getMinimalUserSettings(userId);

        return {
            settings,
            id: userId,
            name: session.user.name,
            email: session.user.email,
            image: session.user.image,
            createdAt: session.user.createdAt,
            gridListView: session.user.gridListView,
            emailVerified: session.user.emailVerified,
            capabilities: getGlobalCapabilities(actor),
            showOnboarding: session.user.showOnboarding,
            privacy: session.user.privacy as PrivacyType,
            backgroundImage: session.user.backgroundImage,
            showUpdateModal: session.user.showUpdateModal,
            hideAggregateRatings: session.user.hideAggregateRatings,
            ratingSystem: session.user.ratingSystem as RatingSystemType,
            searchSelector: session.user.searchSelector as ApiProviderType,
            autoMoveCompletedTvToOnHold: session.user.autoMoveCompletedTvToOnHold,
        };
    }),

    reactivateAccount: publicProcedure
        .input(tokenSchema)
        .handler(async ({ input: { token } }) => {
            const warningTokenHash = await makeSignature(token, serverEnv.BETTER_AUTH_SECRET);

            const userId = inactiveAccountReads.findUserIdByTokenHash(warningTokenHash);
            if (!userId) return { success: false };

            await accountMutations.updateUserLastSeen(userId);

            return { success: true };
        }),

    getConnectedApps: authedProcedure.handler(({ context: { currentUser } }) => {
        return mcpReads.getMcpConnections(currentUser.id);
    }),

    disconnectApp: authedProcedure
        .input(z.object({ clientId: z.string().min(1) }))
        .handler(({ input, context: { currentUser } }) => {
            return mcpMutations.revokeMcpConnection(currentUser.id, input.clientId);
        }),

    getMcpConsentRequest: authedProcedure
        .input(z.object({ oauthQuery: z.string().min(1).max(16384) }))
        .handler(async ({ input, context }) => {
            const query = new URLSearchParams(input.oauthQuery);

            // Endpoint verifies signed authorization query before returning client metadata
            const client = await auth.api.getOAuthClientPublicPrelogin({
                headers: context.reqHeaders ?? new Headers(),
                body: {
                    oauth_query: input.oauthQuery,
                    client_id: query.get("client_id") ?? "",
                },
            });

            return {
                name: client.client_name || "Unnamed assistant",
                callbackOrigin: new URL(query.get("redirect_uri")!).origin,
                scopes: (query.get("scope") ?? "").split(" ").filter(Boolean),
            };
        }),
};
