import {createORPCClient, onError} from "@orpc/client";
import {RPCLink} from "@orpc/client/fetch";
import {SimpleCsrfProtectionLinkPlugin} from "@orpc/client/plugins";
import type {RouterClient} from "@orpc/server";
import type {AppRouter} from "@/server/rpc/router";
import {isRpcError} from "@/client/rpc/errors";


interface RpcAuthHandlers {
    onSessionExpired?: () => void;
    onAdminAuthRequired?: () => void;
}


let authHandlers: RpcAuthHandlers = {};


export const setRpcAuthHandlers = (handlers: RpcAuthHandlers) => {
    authHandlers = handlers;
};


const link = new RPCLink({
    url: () => `${window.location.origin}/api/rpc`,
    plugins: [new SimpleCsrfProtectionLinkPlugin()],
    fetch: (request, init) => fetch(request, { ...init, credentials: "include" }),
    interceptors: [
        onError((error) => {
            if (isRpcError(error, "SESSION_EXPIRED")) {
                authHandlers.onSessionExpired?.();
            }
            else if (isRpcError(error, "ADMIN_AUTH_REQUIRED")) {
                authHandlers.onAdminAuthRequired?.();
            }
        }),
    ],
});


export const rpc: RouterClient<AppRouter> = createORPCClient(link);
