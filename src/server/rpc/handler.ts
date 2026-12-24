import {RPCHandler} from "@orpc/server/fetch";
import {RequestHeadersHandlerPlugin, ResponseHeadersHandlerPlugin} from "@orpc/server/plugins";
import {RPC_ERROR_STATUSES} from "@/shared/schemas/rpc-errors.schema";
import {appRouter} from "@/server/rpc/router";


export const rpcHandler = new RPCHandler(appRouter, {
    errorStatuses: RPC_ERROR_STATUSES,
    plugins: [
        new RequestHeadersHandlerPlugin(),
        new ResponseHeadersHandlerPlugin(),
    ],
});
