import {os, ORPCError, ValidationError as OrpcValidationError} from "@orpc/server";
import type {SchemaIssue} from "@orpc/contract";
import {logger} from "@/server/core/logger";
import {auth} from "@/server/core/auth/auth";
import {type AppContainer, getContainer} from "@/server/core/container";
import {DEFAULT_ERROR_MESSAGE} from "@/shared/utils/constants";
import {DenialReason, MediaType, RoleType} from "@/shared/utils/enums";
import {MCP_READ_SCOPE, MCP_WRITE_SCOPE} from "@/server/mcp/config";
import {hasRequiredRole, toActor} from "@/server/authorization";
import {isAdminAuthenticated} from "@/server/core/auth/admin-auth";
import {resolveMediaTypeActive} from "@/shared/utils/media/list-activation";
import {getAuthState, isAuthenticatedAuthState} from "@/shared/utils/auth";
import {SHARED_LINK_RESPONSE_HEADERS} from "@/shared/schemas/shared-links.schema";
import {
    AdminAuthRequiredError,
    BadRequestError,
    InputValidationError,
    ProfileAccessDeniedError,
    profileAccessErrorMap,
    publicErrorMap,
    RpcNotFoundError,
    RpcValidationError,
    SessionExpiredError,
    UpstreamError,
} from "@/shared/schemas/rpc-errors.schema";
import {ProviderRequestError} from "@/server/api-providers/api/provider-error";
import {
    FormattedError,
    NotFoundError,
    UnauthorizedError,
    ValidationError,
} from "@/server/core/errors";
import type {MediaActorUser, RpcContext, SessionUser} from "@/server/rpc/context";


const getRequestLogPayload = (reqHeaders: Headers | undefined, issues?: readonly SchemaIssue[]) => ({
    referer: reqHeaders?.get("referer") ?? null,
    userAgent: reqHeaders?.get("user-agent") ?? null,
    ...(issues ? { issues } : {}),
});


const formatValidationIssues = (issues: readonly SchemaIssue[]) => {
    const formErrors: string[] = [];
    const fieldErrors: Record<string, string[]> = {};

    for (const issue of issues) {
        const firstSegment = issue.path?.[0];
        const field = typeof firstSegment === "object" && firstSegment !== null && "key" in firstSegment
            ? String(firstSegment.key)
            : firstSegment !== undefined
                ? String(firstSegment)
                : undefined;

        if (field) {
            (fieldErrors[field] ??= []).push(issue.message);
        }
        else {
            formErrors.push(issue.message);
        }
    }

    return { formErrors, fieldErrors };
};


const base = os
    .$context<RpcContext>()
    .errors(publicErrorMap);


const errorMappingMiddleware = base.middleware(async ({ next, context }) => {
    try {
        return await next();
    }
    catch (err) {
        if (err instanceof ORPCError) {
            if (err.cause instanceof OrpcValidationError) {
                logger.warn({ err, request: getRequestLogPayload(context.reqHeaders, err.cause.issues) }, "RPC input validation error");
                const { formErrors, fieldErrors } = formatValidationIssues(err.cause.issues);
                throw new InputValidationError({
                    cause: err.cause,
                    data: { formErrors, fieldErrors },
                    message: err.cause.issues[0]?.message ?? "Invalid input",
                });
            }
            throw err;
        }

        if (err instanceof NotFoundError) {
            throw new RpcNotFoundError();
        }

        if (err instanceof UnauthorizedError) {
            throw new ProfileAccessDeniedError({ data: { visibility: err.type } });
        }

        if (err instanceof ValidationError) {
            throw new RpcValidationError({
                message: err.message,
                data: { field: err.field },
            });
        }

        if (err instanceof ProviderRequestError) {
            if (err.details.statusCode && err.details.statusCode >= 500) {
                throw new UpstreamError({ message: err.message });
            }
            throw new BadRequestError({ message: err.message });
        }

        if (err instanceof FormattedError) {
            throw new BadRequestError({ message: err.message });
        }

        logger.error({ err, request: getRequestLogPayload(context.reqHeaders) }, "Unhandled RPC error");
        throw new ORPCError("INTERNAL_SERVER_ERROR", { message: DEFAULT_ERROR_MESSAGE });
    }
});


const containerMiddleware = base.middleware(async ({ next }) => {
    const container = await getContainer();
    return next({ context: { container } });
});


export const publicProcedure = base
    .use(errorMappingMiddleware)
    .use(containerMiddleware);


const resolveSessionUser = async (
    reqHeaders: Headers | undefined,
    container: AppContainer,
): Promise<SessionUser | undefined> => {
    if (!reqHeaders) return undefined;

    const session = await auth.api.getSession({
        headers: reqHeaders,
        query: { disableCookieCache: true },
    });

    if (!session?.user) return undefined;

    const currentUser: SessionUser = {
        name: session.user.name,
        role: session.user.role,
        id: Number(session.user.id),
        ratingSystem: session.user.ratingSystem,
    };

    void container.services.account
        .updateUserLastSeen(container.cacheManager, currentUser.id)
        .catch((err: unknown) => logger.warn({ err, userId: currentUser.id }, "Failed to update user last seen"));

    return currentUser;
};


export const publicAuthProcedure = publicProcedure.use(async ({ next, context }) => {
    const currentUser = await resolveSessionUser(context.reqHeaders, context.container);

    return next({
        context: {
            currentUser,
            authState: getAuthState(currentUser),
        },
    });
});


export const authedProcedure = publicAuthProcedure
    .errors({ SESSION_EXPIRED: SessionExpiredError })
    .use(({ next, context, errors }) => {
        if (!context.currentUser || !isAuthenticatedAuthState(context.authState)) {
            throw errors.SESSION_EXPIRED();
        }

        return next({
            context: {
                authState: context.authState,
                currentUser: context.currentUser,
            },
        });
    });


export const managerProcedure = authedProcedure.use(({ next, context, errors }) => {
    if (!hasRequiredRole(toActor(context.currentUser), RoleType.MANAGER)) {
        throw errors.NOT_FOUND();
    }

    return next();
});


export const adminProcedure = managerProcedure.use(({ next, context, errors }) => {
    if (!hasRequiredRole(toActor(context.currentUser), RoleType.ADMIN)) {
        throw errors.NOT_FOUND();
    }

    return next();
});


export const adminTokenProcedure = adminProcedure
    .errors({ ADMIN_AUTH_REQUIRED: AdminAuthRequiredError })
    .use(async ({ next, context, errors }) => {
        if (!await isAdminAuthenticated(context.reqHeaders, context.currentUser.id)) {
            throw errors.ADMIN_AUTH_REQUIRED();
        }

        return next();
    });


// Only procedures using these builders accept MCP identity
export const mediaPublicProcedure = publicProcedure.use(async ({ next, context, errors }) => {
    const access = context.mcpAccess;

    if (access) {
        if (!access.scopes.has(MCP_READ_SCOPE)) {
            throw errors.BAD_REQUEST({ message: "This connection does not have permission to read media." });
        }

        // An assistant acts with user's normal permissions, even for admins
        const currentUser: MediaActorUser = { id: access.userId, role: RoleType.USER };
        return next({ context: { currentUser } });
    }

    const sessionUser = await resolveSessionUser(context.reqHeaders, context.container);
    const currentUser: MediaActorUser | undefined = sessionUser;

    return next({ context: { currentUser } });
});


export const mediaReadProcedure = mediaPublicProcedure
    .errors({ SESSION_EXPIRED: SessionExpiredError })
    .use(({ next, context, errors }) => {
        if (!context.currentUser) {
            throw errors.SESSION_EXPIRED();
        }

        return next({ context: { currentUser: context.currentUser } });
    });


export const mediaWriteProcedure = mediaReadProcedure.use(({ next, context, errors }) => {
    const access = context.mcpAccess;

    if (access && !access.scopes.has(MCP_WRITE_SCOPE)) {
        throw errors.BAD_REQUEST({ message: "This connection does not have permission to modify media." });
    }

    return next();
});


interface MediaPublicContext extends RpcContext {
    container: AppContainer;
    currentUser: MediaActorUser | undefined;
}


// Standalone base with no attached middlewares so .use() never duplicates mediaPublicProcedure
const profileMiddlewareBase = os
    .$context<MediaPublicContext>()
    .errors(publicErrorMap);


/**
 * Resolves profile and media-list header preview data.
 * Does not grant access to profile or list content.
 */
export const profilePreviewMiddleware = profileMiddlewareBase.middleware(
    async ({ next, context, errors }, input: { username: string }) => {
        const targetUser = await context.container.services.account.getUserByUsername(input.username);
        if (!targetUser) throw errors.NOT_FOUND();

        return next({
            context: {
                targetUser,
            },
        });
    },
);


export const profileAuthMiddleware = profilePreviewMiddleware
    .errors(profileAccessErrorMap)
    .use(async ({ next, context, errors }) => {
        const decision = await context.container.services.authorization.decideProfile(
            toActor(context.currentUser),
            context.targetUser,
        );

        if (!decision.allowed) {
            throw errors.PROFILE_ACCESS_DENIED({
                data: {
                    visibility: decision.reason === DenialReason.PROFILE_RESTRICTED ? "restricted" : "private",
                },
            });
        }

        return next({
            context: {
                user: context.targetUser,
            },
        });
    });


/**
 * Resolves a public list-header preview only when owner has published requested media list.
 */
export const activeMediaListPreviewMiddleware = profilePreviewMiddleware.use(
    ({ next, context, errors }, input: { username: string; mediaType: MediaType }) => {
        if (!resolveMediaTypeActive(context.targetUser.userMediaSettings, input.mediaType)) {
            throw errors.NOT_FOUND();
        }

        return next();
    },
);


/**
 * Applies profile authorization and activated-list publication boundary
 * before any list-derived data is loaded.
 */
export const activeMediaListAuthMiddleware = profileAuthMiddleware.use(
    ({ next, context, errors }, input: { username: string; mediaType: MediaType }) => {
        if (!resolveMediaTypeActive(context.user.userMediaSettings, input.mediaType)) {
            throw errors.NOT_FOUND();
        }

        return next();
    },
);


export const applySharedLinkHeaders = (resHeaders: Headers | undefined) => {
    if (!resHeaders) return;
    resHeaders.set("X-Robots-Tag", SHARED_LINK_RESPONSE_HEADERS["X-Robots-Tag"]);
    resHeaders.set("Cache-Control", SHARED_LINK_RESPONSE_HEADERS["Cache-Control"]);
    resHeaders.set("Referrer-Policy", SHARED_LINK_RESPONSE_HEADERS["Referrer-Policy"]);
};


export const sharedLinkPublicProcedure = publicProcedure.use(({ next, context }) => {
    applySharedLinkHeaders(context.resHeaders);
    return next();
});
