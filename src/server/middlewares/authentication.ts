import {serverEnv} from "@/server/env";
import {RoleType} from "@/shared/utils/enums";
import {auth} from "@/server/core/auth/auth";
import {logger} from "@/server/core/logger";
import {createMiddleware} from "@tanstack/react-start";
import {getRequest} from "@tanstack/react-start/server";
import {getContainer} from "@/server/core/container";
import {notFound, redirect} from "@tanstack/react-router";
import {getSafeRedirectPath} from "@/shared/utils/redirects";
import {isAdminAuthenticated} from "@/server/core/auth/admin-auth";
import {hasRequiredRole, toActor} from "@/server/authorization";
import {getAuthState, isAuthenticatedAuthState} from "@/shared/utils/auth";


interface SessionUser {
    id: number;
    name: string;
    role: string;
    ratingSystem: string;
}


export const publicAuthMiddleware = createMiddleware({ type: "function" })
    .server(async ({ next }) => {
        const { headers } = getRequest();
        const session = await auth.api.getSession({ headers, query: { disableCookieCache: true } });

        const currentUser: SessionUser | undefined = session?.user
            ? {
                name: session.user.name,
                role: session.user.role,
                id: Number(session.user.id),
                ratingSystem: session.user.ratingSystem,
            }
            : undefined;

        if (currentUser) {
            void getContainer()
                .then((c) => c.services.account.updateUserLastSeen(c.cacheManager, currentUser.id))
                .catch((err) => logger.warn({ err, userId: currentUser.id }, "Failed to update user last seen"));
        }

        return next({
            context: {
                currentUser,
                authState: getAuthState(currentUser),
            }
        });
    });


export const requiredAuthMiddleware = createMiddleware({ type: "function" })
    .middleware([publicAuthMiddleware])
    .server(async ({ next, context: { authState, currentUser } }) => {
        if (!currentUser || !isAuthenticatedAuthState(authState)) {
            const redirectTarget = getSafeRedirectPath(getRequest().headers.get("referer"), serverEnv.VITE_BASE_URL);
            throw redirect({ to: "/login", search: { authExpired: true, redirect: redirectTarget } });
        }

        return next({
            context: {
                authState,
                currentUser,
            }
        });
    });


export const requiredAuthAndManagerRoleMiddleware = createMiddleware({ type: "function" })
    .middleware([requiredAuthMiddleware])
    .server(async ({ next, context: { currentUser } }) => {
        if (!hasRequiredRole(toActor(currentUser), RoleType.MANAGER)) {
            throw notFound();
        }

        return next();
    });


export const requiredAuthAndAdminRoleMiddleware = createMiddleware({ type: "function" })
    .middleware([requiredAuthAndManagerRoleMiddleware])
    .server(async ({ next, context: { currentUser } }) => {
        if (!hasRequiredRole(toActor(currentUser), RoleType.ADMIN)) {
            throw notFound();
        }

        return next();
    });


export const requiredAuthAndAdminTokenMiddleware = createMiddleware({ type: "function" })
    .middleware([requiredAuthAndAdminRoleMiddleware])
    .server(async ({ next, context }) => {
        if (await isAdminAuthenticated(context.currentUser.id)) {
            return next();
        }

        throw redirect({ to: "/admin" });
    });
