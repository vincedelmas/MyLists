import {os, ORPCError, ValidationError as OrpcValidationError} from "@orpc/server";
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
import {rpcErrorDefinitions} from "@/shared/schemas/rpc-errors.schema";
import {ProviderRequestError} from "@/server/api-providers/api/provider-error";
import {
    FormattedError,
    InactiveMediaTypeError,
    NotFoundError,
    UnauthorizedError,
    ValidationError,
} from "@/server/core/errors";
import type {MediaActorUser, RpcContext, SessionUser} from "@/server/rpc/context";


const getRequestLogPayload = (reqHeaders: Headers | undefined, err: unknown) => ({
    referer: reqHeaders?.get("referer") ?? null,
    userAgent: reqHeaders?.get("user-agent") ?? null,
    issues: err instanceof ORPCError && err.cause instanceof OrpcValidationError
        ? err.cause.issues
        : undefined,
});


const base = os
    .$context<RpcContext>()
    .errors(rpcErrorDefinitions);


const errorMappingMiddleware = base.middleware(async ({ next, context, errors }) => {
    try {
        return await next();
    }
    catch (err) {
        if (err instanceof ORPCError) {
            if (err.cause instanceof OrpcValidationError) {
                logger.warn({ err, request: getRequestLogPayload(context.reqHeaders, err) }, "RPC input validation error");
            }
            throw err;
        }

        if (err instanceof NotFoundError) {
            throw errors.NOT_FOUND();
        }

        if (err instanceof UnauthorizedError) {
            throw errors.PROFILE_ACCESS_DENIED({ data: { visibility: err.type } });
        }

        if (err instanceof InactiveMediaTypeError) {
            throw errors.INACTIVE_MEDIA_TYPE({
                message: err.message,
                data: { mediaType: err.mediaType },
            });
        }

        if (err instanceof ValidationError) {
            logger.warn({ err, request: getRequestLogPayload(context.reqHeaders, err) }, "RPC validation error");
            throw errors.VALIDATION_ERROR({
                message: err.message,
                data: { field: err.field },
            });
        }

        if (err instanceof ProviderRequestError) {
            if (err.details.statusCode && err.details.statusCode >= 500) {
                throw errors.UPSTREAM_ERROR({ message: err.message });
            }
            throw errors.BAD_REQUEST({ message: err.message });
        }

        if (err instanceof FormattedError) {
            if (err.args?.code === "authentication_required") {
                throw errors.AUTH_REQUIRED({ message: err.message });
            }
            throw errors.BAD_REQUEST({ message: err.message });
        }

        logger.error({ err, request: getRequestLogPayload(context.reqHeaders, err) }, "Unhandled RPC error");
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


export const authedProcedure = publicAuthProcedure.use(({ next, context, errors }) => {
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


export const adminTokenProcedure = adminProcedure.use(async ({ next, context, errors }) => {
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


export const mediaReadProcedure = mediaPublicProcedure.use(({ next, context, errors }) => {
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


const profileMiddlewareBase = os
    .$context<MediaPublicContext>()
    .errors(rpcErrorDefinitions);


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


export const profileAuthMiddleware = profilePreviewMiddleware.concat(
    async ({ next, context, errors }) => {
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
    },
);


/**
 * Resolves a public list-header preview only when owner has published requested media list.
 */
export const activeMediaListPreviewMiddleware = profilePreviewMiddleware.concat(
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
export const activeMediaListAuthMiddleware = profileAuthMiddleware.concat(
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
