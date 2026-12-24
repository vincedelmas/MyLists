import {RPCHandler} from "@orpc/server/fetch";
import {
    RequestHeadersPlugin,
    ResponseHeadersPlugin,
    SimpleCsrfProtectionHandlerPlugin,
    StrictGetMethodPlugin,
} from "@orpc/server/plugins";
import {appRouter} from "@/server/rpc/router";


export const rpcHandler = new RPCHandler(appRouter, {
    plugins: [
        new RequestHeadersPlugin(),
        new ResponseHeadersPlugin(),
        new SimpleCsrfProtectionHandlerPlugin(),
        new StrictGetMethodPlugin(),
    ],
});
