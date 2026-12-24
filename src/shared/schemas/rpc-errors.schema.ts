import * as z from "zod";
import {createORPCErrorConstructorMap, error} from "@orpc/contract";
import {COMMON_ERROR_STATUSES} from "@orpc/client";
import {MediaType} from "@/shared/utils/enums";


export const SessionExpiredError = error("SESSION_EXPIRED", {
    message: "Your session has expired. Please log in again.",
});

export const AuthRequiredError = error("AUTH_REQUIRED", {
    message: "Log-in or register to continue.",
});

export const AdminAuthRequiredError = error("ADMIN_AUTH_REQUIRED", {
    message: "Admin authentication is required.",
});

export const ProfileAccessDeniedError = error("PROFILE_ACCESS_DENIED", {
    data: z.object({
        visibility: z.enum(["restricted", "private"]),
    }),
});

export const RpcNotFoundError = error("NOT_FOUND", {
    message: "The requested resource was not found.",
});

export const RpcValidationError = error("VALIDATION_ERROR", {
    data: z.object({
        field: z.string(),
    }),
});

export const InputValidationError = error("INPUT_VALIDATION_FAILED", {
    data: z.object({
        formErrors: z.array(z.string()),
        fieldErrors: z.record(z.string(), z.array(z.string()).optional()),
    }),
});

export const InactiveMediaTypeRpcError = error("INACTIVE_MEDIA_TYPE", {
    data: z.object({
        mediaType: z.enum(MediaType),
    }),
});

export const BadRequestError = error("BAD_REQUEST");

export const UpstreamError = error("UPSTREAM_ERROR");


export const rpcErrorMap = {
    SESSION_EXPIRED: SessionExpiredError,
    AUTH_REQUIRED: AuthRequiredError,
    ADMIN_AUTH_REQUIRED: AdminAuthRequiredError,
    PROFILE_ACCESS_DENIED: ProfileAccessDeniedError,
    NOT_FOUND: RpcNotFoundError,
    VALIDATION_ERROR: RpcValidationError,
    INPUT_VALIDATION_FAILED: InputValidationError,
    INACTIVE_MEDIA_TYPE: InactiveMediaTypeRpcError,
    BAD_REQUEST: BadRequestError,
    UPSTREAM_ERROR: UpstreamError,
} as const;


export const rpcErrors = createORPCErrorConstructorMap(rpcErrorMap);


export const RPC_ERROR_STATUSES = {
    ...COMMON_ERROR_STATUSES,
    SESSION_EXPIRED: 401,
    AUTH_REQUIRED: 401,
    ADMIN_AUTH_REQUIRED: 401,
    PROFILE_ACCESS_DENIED: 403,
    VALIDATION_ERROR: 422,
    INPUT_VALIDATION_FAILED: 422,
    INACTIVE_MEDIA_TYPE: 409,
    UPSTREAM_ERROR: 502,
} as const;


export const isAuthRedirectError = (err: unknown) => {
    return err instanceof SessionExpiredError || err instanceof AdminAuthRequiredError;
};
