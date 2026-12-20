import crypto from "crypto";
import {eq} from "drizzle-orm";
import {mcp} from "@better-auth/mcp";
import {clientEnv} from "@/env/client";
import {serverEnv} from "@/env/server";
import {jwt} from "better-auth/plugins";
import {db} from "@/lib/server/database/db";
import {betterAuth} from "better-auth/minimal";
import {logger} from "@/lib/server/core/logger";
import * as schema from "@/lib/server/database/schema";
import {sendEmail} from "@/lib/server/core/mail-sender";
import {createServerOnlyFn} from "@tanstack/react-start";
import {PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, usernameSchema} from "@/lib/schemas/common.schema";
import {drizzleAdapter} from "better-auth/adapters/drizzle";
import {clearAdminCookie} from "@/lib/server/core/admin-auth";
import {getDbClient} from "@/lib/server/database/async-storage";
import {tanstackStartCookies} from "better-auth/tanstack-start";
import {hashPassword, verifyPassword} from "better-auth/crypto";
import {saveImageFromUrl} from "@/lib/server/core/images/image-saver";
import {MCP_RESOURCE, MCP_SCOPES} from "@/lib/server/core/mcp/config";
import {addUsernameSuffix, checkOAuthUsername} from "@/lib/utils/auth";
import {getMediaDefinition} from "@/lib/media-definitions/definition.registry";
import {user as userTable, userMediaSettings} from "@/lib/server/database/schema";
import {APIError, createAuthMiddleware, getSessionFromCtx} from "better-auth/api";
import {ApiProviderType, MediaType, PrivacyType, RatingSystemType, RoleType, Status} from "@/lib/utils/enums";


const mailEnabled = !!(serverEnv.ADMIN_MAIL_USERNAME && serverEnv.ADMIN_MAIL_PASSWORD);
const githubOAuthConfig = serverEnv.GITHUB_CLIENT_ID && serverEnv.GITHUB_CLIENT_SECRET
    ? { clientId: serverEnv.GITHUB_CLIENT_ID, clientSecret: serverEnv.GITHUB_CLIENT_SECRET }
    : null;

const googleOAuthConfig = serverEnv.GOOGLE_CLIENT_ID && serverEnv.GOOGLE_CLIENT_SECRET
    ? { clientId: serverEnv.GOOGLE_CLIENT_ID, clientSecret: serverEnv.GOOGLE_CLIENT_SECRET }
    : null;


const deliverAuthEmail = (message: Parameters<typeof sendEmail>[0]) => {
    void sendEmail(message)
        .catch((err) => logger.error({ err, template: message.template }, "Failed to send authentication email"));
};


const getAuthConfig = createServerOnlyFn(() => betterAuth({
    appName: "MyLists",
    baseURL: clientEnv.VITE_BASE_URL,
    secret: serverEnv.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, { schema, provider: "sqlite" }),
    telemetry: {
        enabled: false,
    },
    onAPIError: {
        errorURL: new URL("/login", clientEnv.VITE_BASE_URL).toString(),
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
            if (ctx.path === "/sign-out") {
                clearAdminCookie();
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
                            ?? addUsernameSuffix("user", crypto.randomBytes(3).toString("hex"));

                        let usernameExists = getDbClient()
                            .select({ id: userTable.id })
                            .from(userTable)
                            .where(eq(userTable.name, username))
                            .get();

                        while (usernameExists) {
                            username = addUsernameSuffix(baseUsername ?? "user", crypto.randomBytes(3).toString("hex"));
                            usernameExists = getDbClient()
                                .select({ id: userTable.id })
                                .from(userTable)
                                .where(eq(userTable.name, username))
                                .get();
                        }

                        return {
                            data: {
                                ...user,
                                name: username,
                                image: await saveImageFromUrl({
                                    imageUrl: user.image ?? undefined,
                                    dirSaveName: "profile-covers",
                                    resize: { width: 300, height: 300 },
                                    defaultName: "",
                                }) || null,
                            },
                        };
                    }

                    const parsedUsername = usernameSchema.safeParse(user.name);
                    if (!parsedUsername.success) {
                        throw new APIError("BAD_REQUEST", {
                            code: "INVALID_USERNAME",
                            message: parsedUsername.error.issues[0].message,
                        });
                    }

                    const usernameExist = getDbClient()
                        .select()
                        .from(userTable)
                        .where(eq(userTable.name, parsedUsername.data))
                        .get();

                    if (usernameExist) {
                        throw new APIError("BAD_REQUEST", {
                            code: "USERNAME_TAKEN",
                            message: "This username is already taken. Please choose another one.",
                        });
                    }

                    return {
                        data: {
                            ...user,
                            name: parsedUsername.data,
                        },
                    };
                },
                after: async (user) => {
                    const mediaTypes = Object.values(MediaType);

                    const userMediaSettingsData = mediaTypes.map((mt) => ({
                        mediaType: mt,
                        userId: Number(user.id),
                        active: (mt === MediaType.MOVIES || mt === MediaType.SERIES),
                        statusCounts: Object.fromEntries(
                            getMediaDefinition(mt).statuses.map((status) => [status, 0])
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

                    const parsedUsername = usernameSchema.safeParse(user.name);
                    if (!parsedUsername.success) {
                        throw new APIError("BAD_REQUEST", {
                            code: "INVALID_USERNAME",
                            message: parsedUsername.error.issues[0].message,
                        });
                    }

                    return { data: { ...user, name: parsedUsername.data } };
                },
            },
        },
    },
    user: {
        additionalFields: {
            profileViews: {
                input: false,
                type: "number",
                returned: true,
                defaultValue: 0,
            },
            backgroundImage: {
                input: false,
                type: "string",
                returned: true,
                defaultValue: "default.jpg",
            },
            role: {
                input: false,
                type: "string",
                returned: true,
                defaultValue: RoleType.USER,
            },
            showUpdateModal: {
                input: false,
                returned: true,
                type: "boolean",
                defaultValue: true,
            },
            hideAggregateRatings: {
                input: false,
                returned: true,
                type: "boolean",
                defaultValue: false,
            },
            gridListView: {
                input: false,
                returned: true,
                type: "boolean",
                defaultValue: true,
            },
            autoMoveCompletedTvToOnHold: {
                input: false,
                returned: true,
                type: "boolean",
                defaultValue: true,
            },
            privacy: {
                input: false,
                type: "string",
                returned: true,
                defaultValue: PrivacyType.RESTRICTED,
            },
            searchSelector: {
                input: false,
                type: "string",
                returned: true,
                defaultValue: ApiProviderType.TMDB,
            },
            ratingSystem: {
                input: false,
                type: "string",
                returned: true,
                defaultValue: RatingSystemType.SCORE,
            },
            showOnboarding: {
                input: false,
                returned: true,
                type: "boolean",
                defaultValue: true,
            },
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
    session: {
        cookieCache: {
            enabled: false,
        },
    },
    account: {
        encryptOAuthTokens: true,
    },
    socialProviders: {
        ...(githubOAuthConfig ? { github: githubOAuthConfig } : {}),
        ...(googleOAuthConfig ? { google: googleOAuthConfig } : {}),
    },
    emailAndPassword: {
        enabled: true,
        autoSignIn: false,
        minPasswordLength: PASSWORD_MIN_LENGTH,
        maxPasswordLength: PASSWORD_MAX_LENGTH,
        disableSignUp: !mailEnabled,
        resetPasswordTokenExpiresIn: 3600,
        revokeSessionsOnPasswordReset: true,
        requireEmailVerification: mailEnabled,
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
            hash: hashPassword,
            verify: ({ hash, password }) => {
                if (!hash.startsWith("$2")) return verifyPassword({ hash, password });
                const bytes = new TextEncoder().encode(password);
                return Bun.password.verify(bytes.length > 72 ? bytes.subarray(0, 72) : password, hash).catch(() => false);
            },
        },
    },
    ...(mailEnabled ? {
        emailVerification: {
            expiresIn: 3600,
            sendOnSignUp: true,
            sendOnSignIn: false,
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
        database: {
            generateId: false,
        },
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
        tanstackStartCookies(),
    ]
}));


export const auth = getAuthConfig();
