import {clientEnv} from "@/env/client";
import {RoleType} from "@/lib/utils/enums";
import {auth} from "@/lib/server/core/auth";
import {logger} from "@/lib/server/core/logger";
import {createMiddleware} from "@tanstack/react-start";
import {getRequest} from "@tanstack/react-start/server";
import {getContainer} from "@/lib/server/core/container";
import {notFound, redirect} from "@tanstack/react-router";
import {getSafeRedirectPath} from "@/lib/utils/redirects";
import {isAdminAuthenticated} from "@/lib/server/core/admin-auth";
import {hasRequiredRole, toActor} from "@/lib/server/authorization";
import {getAuthState, isAuthenticatedAuthState} from "@/lib/utils/auth";


interface SessionUser {
    id: number;
    name: string;
    role: string;
    email: string;
    createdAt: Date;
    updatedAt: Date;
    privacy: string;
    ratingSystem: string;
    profileViews: number;
    image?: string | null;
    gridListView: boolean;
    searchSelector: string;
    emailVerified: boolean;
    showOnboarding: boolean;
    backgroundImage: string;
    showUpdateModal: boolean;
    hideAggregateRatings: boolean;
    autoMoveCompletedTvToOnHold: boolean;
}


export const publicAuthMiddleware = createMiddleware({ type: "function" })
    .server(async ({ next }) => {
        const { headers } = getRequest();
        const session = await auth.api.getSession({ headers, query: { disableCookieCache: true } });

        const currentUser: SessionUser | undefined = session?.user
            ? { ...session.user, id: Number(session.user.id) }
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
            const redirectTarget = getSafeRedirectPath(getRequest().headers.get("referer"), clientEnv.VITE_BASE_URL);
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
