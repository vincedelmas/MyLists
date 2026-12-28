import {withTransaction} from "@/server/database/async-storage";
import {MediaType, Status, UpdateType} from "@/shared/utils/enums";
import {getMediaModule} from "@/server/domain/media/media.registries";
import * as statsMutations from "@/server/domain/stats/stats.mutations";
import type {UpdateUserMedia} from "@/shared/schemas/user-media.schema";
import * as continueReads from "@/server/domain/continue/continue.reads";
import type {ContinueMediaType} from "@/server/domain/continue/continue.reads";
import {getMediaDefinition} from "@/shared/media-definitions/definition.registry";
import * as updateHistoryMutations from "@/server/domain/tracking/update-history.mutations";
import * as mediaOfYearMutations from "@/server/domain/media-of-year/media-of-year.mutations";
import * as notificationMutations from "@/server/domain/notifications/notifications.mutations";
import * as monthlyActivityMutations from "@/server/domain/tracking/monthly-activity.mutations";
import type {CreateBookPayload, UpdateUserBookDetailsPayload} from "@/shared/schemas/books.schema";


type MediaAction = {
    userId: number;
    mediaId: number;
    mediaType: MediaType;
};


const toLoggedMedia = <TMedia extends { id: number; name: string }>(media: TMedia, state: object): TMedia => {
    if ("customTitle" in state && typeof state.customTitle === "string") {
        return { ...media, name: state.customTitle };
    }
    return media;
};


export const createManualBook = async (userId: number, payload: CreateBookPayload) => {
    const store = await getMediaModule(MediaType.BOOKS).service.prepareManualBook(payload);

    return withTransaction(() => {
        const mediaId = store();
        const newState = addMediaToList({ userId, mediaId, mediaType: MediaType.BOOKS });

        return { mediaId, status: newState.status };
    });
};


export const addMediaToList = ({ userId, mediaType, mediaId, status }: MediaAction & { status?: Status }) => {
    return withTransaction(() => {
        const mediaService = getMediaModule(mediaType).service;

        const { newState, media, delta, logPayload } = mediaService.addMediaToUserList(userId, mediaId, status);
        statsMutations.updateUserPreComputedStatsWithDelta(userId, mediaType, mediaId, delta);

        monthlyActivityMutations.logActivityFromDelta({ userId, mediaType, mediaId, delta, updateType: UpdateType.STATUS });
        updateHistoryMutations.logUpdate({
            media: toLoggedMedia(media, newState),
            userId,
            mediaType,
            updateType: UpdateType.STATUS,
            payload: { old_value: logPayload.oldValue, new_value: logPayload.newValue },
        });

        return newState;
    });
};


export const updateUserBookCustomDetails = (userId: number, payload: UpdateUserBookDetailsPayload) => {
    return withTransaction(() => {
        const booksService = getMediaModule(MediaType.BOOKS).service;
        const { newState, delta } = booksService.updateUserCustomDetails(userId, payload);
        statsMutations.updateUserPreComputedStatsWithDelta(userId, MediaType.BOOKS, payload.mediaId, delta);

        return newState;
    });
};


export const updateUserMedia = ({ userId, mediaType, mediaId, payload, activityCorrection }: MediaAction & Pick<UpdateUserMedia, "payload" | "activityCorrection">) => {
    return withTransaction(() => {
        const loggedAt = "loggedAt" in payload ? payload.loggedAt : undefined;

        const timestamp = loggedAt ? `${loggedAt} 12:00:00` : undefined;
        if (timestamp) {
            updateHistoryMutations.deleteRecentInitialAdd(userId, mediaType, mediaId);
        }

        const mediaService = getMediaModule(mediaType).service;
        const { newState, media, delta, logPayload, statusLogPayload } = mediaService.updateUserMediaDetails(userId, mediaId, payload);

        // A preview request throws before committing, rolling back list and season updates too.
        const correction = monthlyActivityMutations.correctActivityFromDelta({
            delta, userId, mediaId, mediaType, activityDate: timestamp, updateType: payload.type,
        }, activityCorrection);

        statsMutations.updateUserPreComputedStatsWithDelta(userId, mediaType, mediaId, delta);
        if (!correction?.keptHistory) {
            monthlyActivityMutations.logActivityFromDelta({
                delta,
                userId,
                mediaId,
                mediaType,
                activityDate: timestamp,
                updateType: statusLogPayload ? UpdateType.STATUS : payload.type,
            });
        }

        const loggedMedia = toLoggedMedia(media, newState);

        if (logPayload) {
            updateHistoryMutations.logUpdate({
                userId,
                mediaType,
                timestamp,
                media: loggedMedia,
                updateType: payload.type,
                payload: { old_value: logPayload.oldValue, new_value: logPayload.newValue },
            });
        }

        if (statusLogPayload) {
            updateHistoryMutations.logUpdate({
                userId,
                mediaType,
                timestamp,
                media: loggedMedia,
                updateType: UpdateType.STATUS,
                payload: { old_value: statusLogPayload.oldValue, new_value: statusLogPayload.newValue },
            });
        }

        return { userMedia: newState, activityCorrection: correction, statusChanged: Boolean(statusLogPayload) };
    });
};


export const continueUserMedia = ({ userId, mediaType, mediaId }: MediaAction & { mediaType: ContinueMediaType }) => {
    return withTransaction(() => {
        const item = continueReads.getItem(userId, mediaType, mediaId);
        const definition = getMediaDefinition(mediaType).continue;

        // Stale card must not restart title that was completed, paused, or removed elsewhere
        if (!item || item.status !== Status.IN_PROGRESS) {
            return { item: null, completed: false };
        }

        const payload = definition.getUpdate(item);
        if (!payload) return { item, completed: false };

        const { userMedia: state } = updateUserMedia({ userId, mediaType, mediaId, payload });
        const completed = state.status === Status.COMPLETED;

        return { item: completed ? null : continueReads.getItem(userId, mediaType, mediaId), completed };
    });
};


export const removeMediaFromList = ({ userId, mediaType, mediaId }: MediaAction) => {
    return withTransaction(() => {
        const mediaService = getMediaModule(mediaType).service;

        const delta = mediaService.removeMediaFromUserList(userId, mediaId);
        updateHistoryMutations.deleteMediaUpdatesForUser(userId, mediaType, mediaId);
        notificationMutations.deleteUserMedia(userId, mediaType, mediaId);
        statsMutations.updateUserPreComputedStatsWithDelta(userId, mediaType, mediaId, delta);
        monthlyActivityMutations.deleteAssociatedActivities(userId, mediaType, mediaId);
        mediaOfYearMutations.deleteUserMediaPicks(userId, mediaType, mediaId);
    });
};
