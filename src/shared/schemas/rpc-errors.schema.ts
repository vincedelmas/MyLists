import * as z from "zod";
import {MediaType} from "@/shared/utils/enums";
import {COMMON_ERROR_STATUSES} from "@orpc/client";
import {createORPCErrorConstructorMap, error} from "@orpc/contract";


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

export const InactiveMediaTypeRpcError = error("INACTIVE_MEDIA_TYPE", {
    data: z.object({
        mediaType: z.enum(MediaType),
    }),
});

export const isAuthRedirectError = (err: unknown) => {
    return err instanceof SessionExpiredError || err instanceof AdminAuthRequiredError;
};

export const BadRequestError = error("BAD_REQUEST");

export const UpstreamError = error("UPSTREAM_ERROR");


export const rpcErrorMap = {
    NOT_FOUND: RpcNotFoundError,
    BAD_REQUEST: BadRequestError,
    UPSTREAM_ERROR: UpstreamError,
    AUTH_REQUIRED: AuthRequiredError,
    SESSION_EXPIRED: SessionExpiredError,
    VALIDATION_ERROR: RpcValidationError,
    ADMIN_AUTH_REQUIRED: AdminAuthRequiredError,
    INACTIVE_MEDIA_TYPE: InactiveMediaTypeRpcError,
    PROFILE_ACCESS_DENIED: ProfileAccessDeniedError,
} as const;


export const rpcErrors = createORPCErrorConstructorMap(rpcErrorMap);


export const RPC_ERROR_STATUSES = {
    ...COMMON_ERROR_STATUSES,
    AUTH_REQUIRED: 401,
    UPSTREAM_ERROR: 502,
    SESSION_EXPIRED: 401,
    VALIDATION_ERROR: 422,
    ADMIN_AUTH_REQUIRED: 401,
    INACTIVE_MEDIA_TYPE: 409,
    PROFILE_ACCESS_DENIED: 403,
} as const;
