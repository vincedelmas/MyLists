import {createServerFn} from "@tanstack/react-start";
import {getContainer} from "@/lib/server/core/container";
import {requiredAuthMiddleware} from "@/lib/server/middlewares/authentication";
import {strictIdSchema} from "@/lib/schemas/common.schema";
import {sharedLinkTargetSchema, sharedListReadSchema} from "@/lib/schemas/shared-links.schema";
import {applySharedResponseHeaders} from "@/lib/server/domain/shared-links/shared-response-headers";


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


export const postRevokeSharedLink = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(strictIdSchema)
    .handler(async ({ data: { id }, context: { currentUser } }) => {
        const container = await getContainer();
        container.services.sharedLinks.revokeLink(currentUser.id, id);
    });


export const getSharedList = createServerFn({ method: "GET" })
    .validator(sharedListReadSchema)
    .handler(async ({ data: { token, filters } }) => {
        applySharedResponseHeaders();
        const container = await getContainer();
        return container.services.sharedLinks.getSharedList(token, filters);
    });


export const getSharedListFilters = createServerFn({ method: "GET" })
    .validator(sharedListReadSchema)
    .handler(async ({ data: { token } }) => {
        applySharedResponseHeaders();
        const container = await getContainer();
        return container.services.sharedLinks.getSharedListFilters(token);
    });
