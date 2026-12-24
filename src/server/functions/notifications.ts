import {createServerFn} from "@tanstack/react-start";
import {getContainer} from "@/server/core/container";
import {strictIdSchema} from "@/shared/schemas/common.schema";
import {notificationSchema} from "@/shared/schemas/social.schema";
import {requiredAuthMiddleware} from "@/server/middlewares/authentication";


export const getNotifications = createServerFn({ method: "GET" })
    .middleware([requiredAuthMiddleware])
    .validator(notificationSchema)
    .handler(async ({ data: { type }, context: { currentUser } }) => {
        const container = await getContainer();
        const notificationsService = container.services.notifications;
        return notificationsService.getLastNotifications(currentUser.id, type);
    });


export const getNotificationsCount = createServerFn({ method: "GET" })
    .middleware([requiredAuthMiddleware])
    .handler(async ({ context: { currentUser } }) => {
        const container = await getContainer();
        const notificationsService = container.services.notifications;
        return notificationsService.countUnreadNotifications(currentUser.id);
    });


export const markAllNotifAsRead = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(notificationSchema)
    .handler(async ({ data: { type }, context: { currentUser } }) => {
        const container = await getContainer();
        const notificationsService = container.services.notifications;
        return notificationsService.markAllAsRead(currentUser.id, type);
    });


export const postDeleteSocialNotif = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(strictIdSchema)
    .handler(async ({ data: { id }, context: { currentUser } }) => {
        const container = await getContainer();
        const notificationsService = container.services.notifications;
        return notificationsService.deleteSocialNotif(currentUser.id, id);
    });
