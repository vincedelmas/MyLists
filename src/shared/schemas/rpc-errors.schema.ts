import * as z from "zod";
import {MediaType} from "@/shared/utils/enums";


export const rpcErrorDefinitions = {
    SESSION_EXPIRED: {
        status: 401,
        message: "Your session has expired. Please log in again.",
    },
    AUTH_REQUIRED: {
        status: 401,
        message: "Log-in or register to continue.",
    },
    ADMIN_AUTH_REQUIRED: {
        status: 401,
        message: "Admin authentication is required.",
    },
    PROFILE_ACCESS_DENIED: {
        status: 403,
        data: z.object({
            visibility: z.enum(["restricted", "private"]),
        }),
    },
    NOT_FOUND: {
        status: 404,
        message: "The requested resource was not found.",
    },
    VALIDATION_ERROR: {
        status: 422,
        data: z.object({
            field: z.string(),
        }),
    },
    INACTIVE_MEDIA_TYPE: {
        status: 409,
        data: z.object({
            mediaType: z.enum(MediaType),
        }),
    },
    BAD_REQUEST: {
        status: 400,
    },
    RATE_LIMITED: {
        status: 429,
        data: z.object({
            retryAfterSeconds: z.number().optional(),
        }),
    },
    UPSTREAM_ERROR: {
        status: 502,
    },
} as const;
