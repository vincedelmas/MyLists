import {eq} from "drizzle-orm";
import {mcp} from "@better-auth/mcp";
import {serverEnv} from "@/server/env";
import {jwt} from "better-auth/plugins";
import {randomBytes} from "node:crypto";
import {getDb} from "@/server/database/db";
import {logger} from "@/server/core/logger";
import {betterAuth} from "better-auth/minimal";
import {verifyPassword} from "better-auth/crypto";
import * as schema from "@/server/database/schema";
import {sendEmail} from "@/server/core/mail/mail-sender";
import {getDbClient} from "@/server/database/async-storage";
import {drizzleAdapter} from "better-auth/adapters/drizzle";
import {MCP_RESOURCE, MCP_SCOPES} from "@/server/mcp/config";
import {saveImageFromUrl} from "@/server/core/images/image-saver";
import {addUsernameSuffix, checkOAuthUsername} from "@/shared/utils/auth";
import {user as userTable, userMediaSettings} from "@/server/database/schema";
import {APIError, createAuthMiddleware, getSessionFromCtx} from "better-auth/api";
import {getAdminCookieName, getAdminCookieOptions} from "@/server/core/auth/admin-auth";
import {ALL_MEDIA_TYPES, getMediaDefinition} from "@/shared/media-definitions/definition.registry";
import {PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, usernameSchema} from "@/shared/schemas/common.schema";
import {ApiProviderType, PrivacyType, RatingSystemType, RoleType, Status} from "@/shared/utils/enums";


const mailEnabled = !!(serverEnv.ADMIN_MAIL_USERNAME && serverEnv.ADMIN_MAIL_PASSWORD);


const deliverAuthEmail = (message: Parameters<typeof sendEmail>[0]) => {
    void sendEmail(message)
        .catch((err) => logger.error({ err, template: message.template }, "Failed to send authentication email"));
};


const parseUsername = (name: unknown) => {
    const parsed = usernameSchema.safeParse(name);
    if (!parsed.success) {
        throw new APIError("BAD_REQUEST", {
            code: "INVALID_USERNAME",
            message: parsed.error.issues[0].message,
        });
    }
    return parsed.data;
};


const isUsernameTaken = (name: string) => Boolean(
    getDbClient()
        .select({ id: userTable.id })
        .from(userTable)
        .where(eq(userTable.name, name))
        .get(),
);


export const auth = betterAuth({
    appName: "MyLists",
    baseURL: serverEnv.VITE_BASE_URL,
    secret: serverEnv.BETTER_AUTH_SECRET,
    database: drizzleAdapter(getDb(), { schema, provider: "sqlite" }),
    telemetry: { enabled: false },
    onAPIError: {
        errorURL: new URL("/login", serverEnv.VITE_BASE_URL).toString(),
    },
    rateLimit: {
        customRules: {
            "/send-verification-email": { max: 3, window: 5 * 60 },
        },
    },
    logger: {
        level: "info",
        log: (level, message, ...args) => {
            logger[level]({
                source: "better-auth",
                err: args.find((arg) => arg instanceof Error),
                details: args.filter((arg) => !(arg instanceof Error)),
            }, message);
        },
    },
    hooks: {
        before: createAuthMiddleware(async (ctx) => {
            if (ctx.path === "/change-email") {
                const session = await getSessionFromCtx(ctx, { disableCookieCache: true });

                if (session && !session.user.emailVerified) {
                    throw new APIError("FORBIDDEN", {
                        code: "EMAIL_NOT_VERIFIED",
                        message: "Verify your current email address before changing it.",
                    });
                }
            }
        }),
        after: createAuthMiddleware(async (ctx) => {
            if (
                ctx.path === "/sign-out"
                || ctx.path === "/change-password"
                || ctx.path === "/reset-password"
                || ctx.path === "/revoke-sessions"
                || ctx.path === "/revoke-other-sessions"
            ) {
                ctx.setCookie(getAdminCookieName(), "", { ...getAdminCookieOptions(), maxAge: 0 });
            }
        }),
    },
    databaseHooks: {
        // MyLists does not use provider ID tokens after the OAuth callback.
        account: {
            create: {
                before: async (account) => ({ data: { ...account, idToken: null } }),
            },
            update: {
                before: async (account) => ({ data: { ...account, idToken: null } }),
            },
        },
        user: {
            create: {
                before: async (user, context) => {
                    if (context?.path.startsWith("/callback/")) {
                        const baseUsername = checkOAuthUsername(user.name);
                        let username = baseUsername
                            ?? addUsernameSuffix("user", randomBytes(3).toString("hex"));

                        while (isUsernameTaken(username)) {
                            username = addUsernameSuffix(baseUsername ?? "user", randomBytes(3).toString("hex"));
                        }

                        return {
                            data: {
                                ...user,
                                name: username,
                                image: await saveImageFromUrl({
                                    defaultName: "",
                                    dirSaveName: "profile-covers",
                                    imageUrl: user.image ?? undefined,
                                    resize: { width: 300, height: 300 },
                                }) || null,
                            },
                        };
                    }

                    const username = parseUsername(user.name);
                    if (isUsernameTaken(username)) {
                        throw new APIError("BAD_REQUEST", {
                            code: "USERNAME_TAKEN",
                            message: "This username is already taken. Please choose another one.",
                        });
                    }

                    return { data: { ...user, name: username } };
                },
                after: async (user) => {
                    const userMediaSettingsData = ALL_MEDIA_TYPES.map((mt) => ({
                        mediaType: mt,
                        userId: Number(user.id),
                        active: getMediaDefinition(mt).alwaysActive,
                        statusCounts: Object.fromEntries(
                            getMediaDefinition(mt).statuses.map((status) => [status, 0]),
                        ) as Record<Status, number>,
                    }));

                    await getDbClient()
                        .insert(userMediaSettings)
                        .values(userMediaSettingsData)
                        .onConflictDoNothing();
                },
            },
            update: {
                before: async (user) => {
                    if (user.name === undefined) return;
                    return { data: { ...user, name: parseUsername(user.name) } };
                },
            },
        },
    },
    user: {
        additionalFields: {
            role: { type: "string", input: false, defaultValue: RoleType.USER },
            privacy: { type: "string", input: false, defaultValue: PrivacyType.RESTRICTED },
            gridListView: { type: "boolean", input: false, defaultValue: true },
            showOnboarding: { type: "boolean", input: false, defaultValue: true },
            backgroundImage: { type: "string", input: false, defaultValue: "default.jpg" },
            showUpdateModal: { type: "boolean", input: false, defaultValue: true },
            ratingSystem: { type: "string", input: false, defaultValue: RatingSystemType.SCORE },
            searchSelector: { type: "string", input: false, defaultValue: ApiProviderType.TMDB },
            hideAggregateRatings: { type: "boolean", input: false, defaultValue: false },
            autoMoveCompletedTvToOnHold: { type: "boolean", input: false, defaultValue: true },
        },
        changeEmail: {
            enabled: mailEnabled,
            sendChangeEmailConfirmation: async ({ user, newEmail, url }) => {
                deliverAuthEmail({
                    newEmail,
                    link: url,
                    to: user.email,
                    username: user.name,
                    template: "changeEmail",
                    subject: "MyLists - Approve your email address change",
                });
            },
        },
    },
    account: {
        encryptOAuthTokens: true,
    },
    socialProviders: {
        ...(serverEnv.GITHUB_CLIENT_ID && serverEnv.GITHUB_CLIENT_SECRET ? {
            github: {
                clientId: serverEnv.GITHUB_CLIENT_ID,
                clientSecret: serverEnv.GITHUB_CLIENT_SECRET,
            },
        } : {}),
        ...(serverEnv.GOOGLE_CLIENT_ID && serverEnv.GOOGLE_CLIENT_SECRET ? {
            google: {
                clientId: serverEnv.GOOGLE_CLIENT_ID,
                clientSecret: serverEnv.GOOGLE_CLIENT_SECRET,
            },
        } : {}),
    },
    emailAndPassword: {
        enabled: true,
        autoSignIn: false,
        disableSignUp: !mailEnabled,
        revokeSessionsOnPasswordReset: true,
        requireEmailVerification: mailEnabled,
        minPasswordLength: PASSWORD_MIN_LENGTH,
        maxPasswordLength: PASSWORD_MAX_LENGTH,
        ...(mailEnabled ? {
            sendResetPassword: async ({ user, url }: { user: { email: string; name: string }; url: string }) => {
                deliverAuthEmail({
                    link: url,
                    to: user.email,
                    username: user.name,
                    template: "resetPassword",
                    subject: "MyLists - Reset Your Password",
                });
            },
        } : {}),
        password: {
            verify: ({ hash, password }) => {
                if (!hash.startsWith("$2")) return verifyPassword({ hash, password });
                const bytes = new TextEncoder().encode(password);
                return Bun.password.verify(bytes.length > 72 ? bytes.subarray(0, 72) : password, hash).catch(() => false);
            },
        },
    },
    ...(mailEnabled ? {
        emailVerification: {
            sendOnSignUp: true,
            autoSignInAfterVerification: true,
            sendVerificationEmail: async ({ user, url }: { user: { email: string; name: string }; url: string }) => {
                deliverAuthEmail({
                    link: url,
                    to: user.email,
                    username: user.name,
                    template: "register",
                    subject: "MyLists - Verify your email address",
                });
            },
        },
    } : {}),
    advanced: {
        cookiePrefix: "mylists",
        database: { generateId: false },
        ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    },
    plugins: [
        jwt({ disableSettingJwtHeader: true }),
        mcp({
            scopes: MCP_SCOPES,
            resource: MCP_RESOURCE,
            loginPage: "/oauth/login",
            consentPage: "/oauth/consent",
            accessTokenExpiresIn: 15 * 60,
            allowPublicClientPrelogin: true,
            allowDynamicClientRegistration: true,
            allowUnauthenticatedClientRegistration: true,
            grantTypes: ["authorization_code", "refresh_token"],
            clientPrivileges: () => false,
            customAccessTokenClaims: () => ({ mylistsIssuedAt: Date.now() }),
        }),
    ],
});
