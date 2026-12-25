import {createORPCClient} from "@orpc/client";
import {RPCLink} from "@orpc/client/fetch";
import type {RouterClient} from "@orpc/server";
import type {AppRouter} from "@/server/rpc/router";


const link = new RPCLink({
    url: "/api/rpc",
    fetch: (url, init) => fetch(url, { ...init, credentials: "include" }),
});


export const rpc: RouterClient<AppRouter> = createORPCClient(link);
