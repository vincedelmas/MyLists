import {appRouter} from "@/server/rpc/router";
import {RPCHandler} from "@orpc/server/fetch";
import {RPC_ERROR_STATUSES} from "@/shared/schemas/rpc-errors.schema";
import {RequestHeadersHandlerPlugin, RequestLimitHandlerPlugin, ResponseHeadersHandlerPlugin} from "@orpc/server/plugins";


const MAX_RPC_BODY_BYTES = 25 * 1024 * 1024;


export const rpcHandler = new RPCHandler(appRouter, {
    errorStatuses: RPC_ERROR_STATUSES,
    plugins: [
        new RequestLimitHandlerPlugin({ maxBodySize: MAX_RPC_BODY_BYTES }),
        new RequestHeadersHandlerPlugin(),
        new ResponseHeadersHandlerPlugin(),
    ],
});
