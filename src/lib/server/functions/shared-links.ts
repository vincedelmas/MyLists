import {createServerFn} from "@tanstack/react-start";
import {getContainer} from "@/lib/server/core/container";
import {setResponseHeader} from "@tanstack/react-start/server";
import {requiredAuthMiddleware} from "@/lib/server/middlewares/authentication";
import {
    sharedLinkIdSchema,
    sharedLinkTargetSchema,
    sharedLinkTokenParamSchema,
    sharedListFilterSearchSchema,
    sharedListReadSchema,
} from "@/lib/schemas/shared-links.schema";


const applySharedResponseHeaders = () => {
    setResponseHeader("Referrer-Policy", "no-referrer");
    setResponseHeader("X-Robots-Tag", "noindex, nofollow");
    setResponseHeader("Cache-Control", "private, no-store");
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
    .validator(sharedListReadSchema)
    .handler(async ({ data: { token, filters } }) => {
        applySharedResponseHeaders();

        const container = await getContainer();
        return container.services.sharedLinks.getSharedList(token, filters);
    });


export const getSharedListFilters = createServerFn({ method: "GET" })
    .validator(sharedLinkTokenParamSchema)
    .handler(async ({ data: { token } }) => {
        applySharedResponseHeaders();

        const container = await getContainer();
        return container.services.sharedLinks.getSharedListFilters(token);
    });


export const getSharedListSearchFilters = createServerFn({ method: "GET" })
    .validator(sharedListFilterSearchSchema)
    .handler(async ({ data }) => {
        applySharedResponseHeaders();

        const container = await getContainer();
        return container.services.sharedLinks.searchSharedListFilters(data);
    });
