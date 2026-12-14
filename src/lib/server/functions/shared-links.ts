import {RateLimiterRes} from "rate-limiter-flexible";
import {createServerFn} from "@tanstack/react-start";
import {getContainer} from "@/lib/server/core/container";
import {FormattedError} from "@/lib/utils/error-classes";
import {createRateLimiter} from "@/lib/server/core/rate-limiter";
import {getRequestHeader, getRequestIP, setResponseHeader} from "@tanstack/react-start/server";
import {publicAuthMiddleware, requiredAuthMiddleware} from "@/lib/server/middlewares/authentication";
import {
    sharedLinkIdSchema,
    sharedLinkTargetSchema,
    sharedLinkTokenParamSchema,
    sharedListFilterSearchSchema,
    sharedListReadSchema,
} from "@/lib/schemas/shared-links.schema";


let sharedListRateLimiter: ReturnType<typeof createRateLimiter> | undefined;


const consumeSharedListRateLimit = async () => {
    const limiter = await (sharedListRateLimiter ??= createRateLimiter({
        points: 60,
        duration: 60,
        keyPrefix: "shared-list",
    }));

    const key = getRequestIP({ xForwardedFor: true }) ?? getRequestHeader("cf-connecting-ip") ?? "unknown";

    try {
        await limiter.consume(key);
    }
    catch (error) {
        if (!(error instanceof RateLimiterRes)) throw error;
        throw new FormattedError("Too many requests. Please try again in a moment.");
    }
};


const applySharedResponseHeaders = () => {
    setResponseHeader("Cache-Control", "private, no-store");
    setResponseHeader("Referrer-Policy", "no-referrer");
    setResponseHeader("X-Robots-Tag", "noindex, nofollow");
};


export const getOwnSharedLinks = createServerFn({ method: "GET" })
    .middleware([requiredAuthMiddleware])
    .handler(async ({ context: { currentUser } }) => {
        const container = await getContainer();
        return container.services.sharedLinks.getOwnLinks(currentUser.id);
    });


export const postEnableSharedLink = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(sharedLinkTargetSchema)
    .handler(async ({ data, context: { currentUser } }) => {
        const container = await getContainer();
        return container.services.sharedLinks.enableLink(currentUser.id, data);
    });


export const postRegenerateSharedLink = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(sharedLinkIdSchema)
    .handler(async ({ data: { id }, context: { currentUser } }) => {
        const container = await getContainer();
        return container.services.sharedLinks.regenerateLink(currentUser.id, id);
    });


export const postRevokeSharedLink = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(sharedLinkIdSchema)
    .handler(async ({ data: { id }, context: { currentUser } }) => {
        const container = await getContainer();
        container.services.sharedLinks.revokeLink(currentUser.id, id);
    });


export const postRevokeAllSharedLinks = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .handler(async ({ context: { currentUser } }) => {
        const container = await getContainer();
        container.services.sharedLinks.revokeAllLinks(currentUser.id);
    });


export const getSharedList = createServerFn({ method: "GET" })
    .middleware([publicAuthMiddleware])
    .validator(sharedListReadSchema)
    .handler(async ({ data: { token, filters }, context: { currentUser } }) => {
        applySharedResponseHeaders();
        await consumeSharedListRateLimit();

        const container = await getContainer();
        return container.services.sharedLinks.getSharedList(token, filters, currentUser?.id);
    });


export const getSharedListFilters = createServerFn({ method: "GET" })
    .middleware([publicAuthMiddleware])
    .validator(sharedLinkTokenParamSchema)
    .handler(async ({ data: { token } }) => {
        applySharedResponseHeaders();
        await consumeSharedListRateLimit();

        const container = await getContainer();
        return container.services.sharedLinks.getSharedListFilters(token);
    });


export const getSharedListSearchFilters = createServerFn({ method: "GET" })
    .middleware([publicAuthMiddleware])
    .validator(sharedListFilterSearchSchema)
    .handler(async ({ data }) => {
        applySharedResponseHeaders();
        await consumeSharedListRateLimit();

        const container = await getContainer();
        return container.services.sharedLinks.searchSharedListFilters(data);
    });
