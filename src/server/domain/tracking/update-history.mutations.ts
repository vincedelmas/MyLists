import {isDeepStrictEqual} from "node:util";
import {and, desc, eq, inArray} from "drizzle-orm";
import {userMediaUpdate} from "@/server/database/schema";
import {MediaType, UpdateType} from "@/shared/utils/enums";
import {dateFromUTCInput} from "@/shared/utils/formatting/date";
import type {LogUpdateParams} from "@/server/types/user-updates.types";
import {getDbClient, withTransaction} from "@/server/database/async-storage";
import * as updateHistoryReads from "@/server/domain/tracking/update-history.reads";


const UPDATE_THRESHOLD_SEC = 300;


export const deleteUserUpdates = (userId: number, updateIds: number[], returnData: boolean) => {
    return withTransaction(() => {
        getDbClient()
            .delete(userMediaUpdate)
            .where(and(eq(userMediaUpdate.userId, userId), inArray(userMediaUpdate.id, updateIds)))
            .run();

        if (returnData) {
            return updateHistoryReads.getUserUpdates(userId, 6).at(-1) ?? null;
        }
    });
};


export const deleteMediaUpdates = (mediaType: MediaType, mediaIds: number[]) => {
    getDbClient()
        .delete(userMediaUpdate)
        .where(and(eq(userMediaUpdate.mediaType, mediaType), inArray(userMediaUpdate.mediaId, mediaIds)))
        .run();
};


export const deleteMediaUpdatesForUser = (userId: number, mediaType: MediaType, mediaId: number) => {
    getDbClient()
        .delete(userMediaUpdate)
        .where(and(
            eq(userMediaUpdate.userId, userId),
            eq(userMediaUpdate.mediaType, mediaType),
            eq(userMediaUpdate.mediaId, mediaId),
        ))
        .run();
};


export const deleteRecentInitialAdd = (userId: number, mediaType: MediaType, mediaId: number) => {
    const previousUpdate = getDbClient()
        .select()
        .from(userMediaUpdate)
        .where(and(
            eq(userMediaUpdate.userId, userId),
            eq(userMediaUpdate.mediaId, mediaId),
            eq(userMediaUpdate.mediaType, mediaType),
            eq(userMediaUpdate.updateType, UpdateType.STATUS),
        ))
        .orderBy(desc(userMediaUpdate.timestamp))
        .get();

    if (!previousUpdate || previousUpdate.payload?.old_value !== null) return;

    const elapsedSec = (Date.now() - dateFromUTCInput(previousUpdate.timestamp).getTime()) / 1000;
    if (elapsedSec > UPDATE_THRESHOLD_SEC) return;

    getDbClient()
        .delete(userMediaUpdate)
        .where(eq(userMediaUpdate.id, previousUpdate.id))
        .run();
};


export const logUpdate = ({ userId, mediaType, media, updateType, payload, timestamp }: LogUpdateParams) => {
    if (isDeepStrictEqual(payload.old_value, payload.new_value)) return;

    const newUpdate = {
        userId,
        payload,
        mediaType,
        updateType,
        mediaId: media.id,
        mediaName: media.name,
        ...(timestamp ? { timestamp } : {}),
    };

    const previousUpdate = getDbClient()
        .select()
        .from(userMediaUpdate).where(and(
            eq(userMediaUpdate.userId, userId),
            eq(userMediaUpdate.mediaId, media.id),
            eq(userMediaUpdate.mediaType, mediaType),
        ))
        .orderBy(desc(userMediaUpdate.timestamp), desc(userMediaUpdate.id))
        .get();

    if (previousUpdate?.updateType === updateType && !timestamp) {
        const elapsedSec = (Date.now() - dateFromUTCInput(previousUpdate.timestamp).getTime()) / 1000;

        const isProgress = [UpdateType.TV, UpdateType.PAGE, UpdateType.CHAPTER, UpdateType.PLAYTIME, UpdateType.REDO]
            .some(type => type === updateType);

        const continuous = previousUpdate.payload && isDeepStrictEqual(previousUpdate.payload.new_value, payload.old_value);

        if (elapsedSec >= 0 && elapsedSec <= UPDATE_THRESHOLD_SEC && (!isProgress || continuous)) {
            if (isProgress) {
                newUpdate.payload = { ...payload, old_value: previousUpdate.payload!.old_value };
            }
            getDbClient()
                .delete(userMediaUpdate)
                .where(eq(userMediaUpdate.id, previousUpdate.id))
                .run();
        }
    }

    if (!isDeepStrictEqual(newUpdate.payload.old_value, newUpdate.payload.new_value)) {
        getDbClient()
            .insert(userMediaUpdate)
            .values(newUpdate)
            .run();
    }
};
