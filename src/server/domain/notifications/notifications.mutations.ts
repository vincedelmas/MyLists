import {and, eq, inArray, ne} from "drizzle-orm";
import type {NotifTab} from "@/shared/schemas/social.schema";
import {MediaType, SocialNotifType} from "@/shared/utils/enums";
import {compareCalendarDates} from "@/shared/utils/formatting/date";
import type {UpComingMedia} from "@/server/types/notifications.types";
import {getDbClient, withTransaction} from "@/server/database/async-storage";
import {mediaNotifications, socialNotifications} from "@/server/database/schema";
import * as notificationReads from "@/server/domain/notifications/notifications.reads";


export const createSocial = (data: typeof socialNotifications.$inferInsert) => {
    if (data.featureRequestId) {
        getDbClient()
            .delete(socialNotifications)
            .where(and(
                eq(socialNotifications.type, data.type),
                eq(socialNotifications.userId, data.userId),
                eq(socialNotifications.actorId, data.actorId),
                eq(socialNotifications.featureRequestId, data.featureRequestId),
            )).run();
    }

    getDbClient()
        .insert(socialNotifications)
        .values(data)
        .onConflictDoNothing().run();
};


export const deleteSocialBetweenUsers = (recipientId: number, actorId: number, types: SocialNotifType[]) => {
    getDbClient()
        .delete(socialNotifications)
        .where(and(
            eq(socialNotifications.userId, recipientId),
            eq(socialNotifications.actorId, actorId),
            inArray(socialNotifications.type, types),
        )).run();
};


export const deleteSocial = (userId: number, notificationId: number) => {
    getDbClient()
        .delete(socialNotifications)
        .where(and(
            eq(socialNotifications.userId, userId),
            eq(socialNotifications.id, notificationId),
            ne(socialNotifications.type, SocialNotifType.FOLLOW_REQUESTED),
        ))
        .run();
};


export const createMediaNotifications = (mediaType: MediaType, mediaArray: UpComingMedia[]) => {
    if (mediaArray.length === 0) return;

    withTransaction(() => {
        for (const item of mediaArray) {
            const notification = notificationReads.findLatestMedia(item.userId, mediaType, item.mediaId);
            const season = item.seasonToAir ?? null;
            const episode = item.episodeToAir ?? null;

            if (
                notification
                && compareCalendarDates(notification.releaseDate, item.date) === 0
                && (notification.season ?? null) === season
                && (notification.episode ?? null) === episode
            ) {
                continue;
            }

            getDbClient()
                .insert(mediaNotifications)
                .values({
                    userId: item.userId,
                    name: item.mediaName,
                    mediaType,
                    mediaId: item.mediaId,
                    releaseDate: item.date,
                    ...(season !== null ? { season } : {}),
                    ...(episode !== null ? {
                        episode,
                        isSeasonFinale: item.lastEpisode != null && item.lastEpisode === episode && episode !== 1,
                    } : {}),
                })
                .run();
        }
    });
};


export const deleteMedia = (mediaType: MediaType, mediaIds: number[]) => {
    getDbClient()
        .delete(mediaNotifications)
        .where(and(eq(mediaNotifications.mediaType, mediaType), inArray(mediaNotifications.mediaId, mediaIds))).run();
};


export const deleteUserMedia = (userId: number, mediaType: MediaType, mediaId: number) => {
    getDbClient()
        .delete(mediaNotifications)
        .where(and(
            eq(mediaNotifications.userId, userId),
            eq(mediaNotifications.mediaId, mediaId),
            eq(mediaNotifications.mediaType, mediaType),
        )).run();
};


export const markAllAsRead = (userId: number, type: NotifTab) => {
    const table = type === "social" ? socialNotifications : mediaNotifications;

    getDbClient()
        .update(table)
        .set({ read: true })
        .where(and(eq(table.userId, userId), eq(table.read, false)))
        .run();
};
