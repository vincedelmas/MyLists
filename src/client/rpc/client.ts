import {createORPCClient, onError} from "@orpc/client";
import {RPCLink} from "@orpc/client/fetch";
import type {RouterClient} from "@orpc/server";
import type {AppRouter} from "@/server/rpc/router";
import {AdminAuthRequiredError, SessionExpiredError} from "@/shared/schemas/rpc-errors.schema";


interface RpcAuthHandlers {
    onSessionExpired?: () => void;
    onAdminAuthRequired?: () => void;
}


let authHandlers: RpcAuthHandlers = {};


export const setRpcAuthHandlers = (handlers: RpcAuthHandlers) => {
    authHandlers = handlers;
};


const link = new RPCLink({
    url: "/api/rpc",
    fetch: (url, init) => fetch(url, { ...init, credentials: "include" }),
    interceptors: [
        onError((error) => {
            if (error instanceof SessionExpiredError) {
                authHandlers.onSessionExpired?.();
            }
            else if (error instanceof AdminAuthRequiredError) {
                authHandlers.onAdminAuthRequired?.();
            }
        }),
    ],
});


export const rpc: RouterClient<AppRouter> = createORPCClient(link);
