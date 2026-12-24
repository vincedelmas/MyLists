import type * as z from "zod";
import {ORPCError} from "@orpc/client";
import {rpcErrorDefinitions} from "@/shared/schemas/rpc-errors.schema";


export type RpcErrorCode = keyof typeof rpcErrorDefinitions;


type RpcErrorData<C extends RpcErrorCode> =
    (typeof rpcErrorDefinitions)[C] extends { data: z.ZodType }
        ? z.infer<(typeof rpcErrorDefinitions)[C]["data"]>
        : undefined;


export const isRpcError = <C extends RpcErrorCode>(
    error: unknown,
    code: C,
): error is ORPCError<C, RpcErrorData<C>> => {
    return error instanceof ORPCError && error.defined && error.code === code;
};


export const isAuthRedirectError = (error: unknown) => {
    return isRpcError(error, "SESSION_EXPIRED") || isRpcError(error, "ADMIN_AUTH_REQUIRED");
};
