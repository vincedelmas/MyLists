import type {MediaType} from "@/shared/utils/enums";
import {getDbClient} from "@/server/database/async-storage";
import type {NotifTab} from "@/shared/schemas/social.schema";
import {and, desc, eq, getTableColumns, sql} from "drizzle-orm";
import {featureRequests, mediaNotifications, socialNotifications, user} from "@/server/database/schema";


export const findLatestMedia = (userId: number, mediaType: MediaType, mediaId: number) => {
    return getDbClient()
        .select()
        .from(mediaNotifications)
        .where(and(
            eq(mediaNotifications.userId, userId),
            eq(mediaNotifications.mediaId, mediaId),
            eq(mediaNotifications.mediaType, mediaType),
        ))
        .orderBy(desc(mediaNotifications.createdAt), desc(mediaNotifications.id))
        .get();
};


export const getLast = (userId: number, type: NotifTab, limit = 8) => {
    if (type === "social") {
        return getDbClient()
            .select({
                ...getTableColumns(socialNotifications),
                actor: { id: user.id, name: user.name, image: user.image },
                featureRequest: { id: featureRequests.id, title: featureRequests.title },
            })
            .from(socialNotifications)
            .innerJoin(user, eq(user.id, socialNotifications.actorId))
            .leftJoin(featureRequests, eq(featureRequests.id, socialNotifications.featureRequestId))
            .where(eq(socialNotifications.userId, userId))
            .orderBy(desc(socialNotifications.createdAt))
            .limit(limit)
            .all();
    }

    return getDbClient()
        .select()
        .from(mediaNotifications)
        .where(eq(mediaNotifications.userId, userId))
        .orderBy(desc(mediaNotifications.createdAt))
        .limit(limit)
        .all();
};


export const countUnread = (userId: number) => {
    const social = getDbClient()
        .select({ count: sql<number>`count(*)` })
        .from(socialNotifications)
        .where(and(eq(socialNotifications.userId, userId), eq(socialNotifications.read, false)))
        .get()?.count ?? 0;

    const media = getDbClient()
        .select({ count: sql<number>`count(*)` })
        .from(mediaNotifications)
        .where(and(eq(mediaNotifications.userId, userId), eq(mediaNotifications.read, false)))
        .get()?.count ?? 0;

    return {
        media,
        social,
        total: social + media,
    };
};
