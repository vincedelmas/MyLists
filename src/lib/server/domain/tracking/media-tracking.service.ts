import type {CreateBookPayload, UpdateUserBookDetailsPayload} from "@/lib/schemas/books.schema";
import type {UpdateUserMedia} from "@/lib/schemas/user-media.schema";
import {MediaType, Status, UpdateType} from "@/lib/utils/enums";
import {withTransaction} from "@/lib/server/database/async-storage";
import {StatsService} from "@/lib/server/domain/stats/stats.service";
import {getMediaDefinition} from "@/lib/media-definitions/definition.registry";
import {MediaServiceRegistry} from "@/lib/server/domain/media/media.registries";
import {UpdateHistoryService} from "@/lib/server/domain/tracking/update-history.service";
import {NotificationsService} from "@/lib/server/domain/notifications/notifications.service";
import {MonthlyActivityService} from "@/lib/server/domain/tracking/monthly-activity.service";
import {MediaOfYearRepository} from "@/lib/server/domain/media-of-year/media-of-year.repository";
import {ContinueMediaType, getContinueItem} from "@/lib/server/domain/continue/continue.repository";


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


export class MediaTrackingService {
    constructor(
        private statsService: StatsService,
        private activityService: MonthlyActivityService,
        private updateHistoryService: UpdateHistoryService,
        private notificationsService: NotificationsService,
        private mediaServiceRegistry: MediaServiceRegistry,
        private mediaOfYearRepository = MediaOfYearRepository,
    ) {
    }

    async createManualBook(userId: number, payload: CreateBookPayload) {
        const store = await this.mediaServiceRegistry.get(MediaType.BOOKS).prepareManualBook(payload);

        return withTransaction(() => {
            const mediaId = store();
            const newState = this.addMediaToList({ userId, mediaId, mediaType: MediaType.BOOKS });

            return { mediaId, status: newState.status };
        });
    }

    addMediaToList({ userId, mediaType, mediaId, status }: MediaAction & { status?: Status }) {
        return withTransaction(() => {
            const mediaService = this.mediaServiceRegistry.get(mediaType);

            const { newState, media, delta, logPayload } = mediaService.addMediaToUserList(userId, mediaId, status);
            this.statsService.updateUserPreComputedStatsWithDelta(userId, mediaType, mediaId, delta);

            this.activityService.logActivityFromDelta({ userId, mediaType, mediaId, delta, updateType: UpdateType.STATUS });
            this.updateHistoryService.logUpdate({
                media: toLoggedMedia(media, newState),
                userId,
                mediaType,
                updateType: UpdateType.STATUS,
                payload: { old_value: logPayload.oldValue, new_value: logPayload.newValue },
            });

            return newState;
        });
    }

    updateUserBookCustomDetails(userId: number, payload: UpdateUserBookDetailsPayload) {
        return withTransaction(() => {
            const booksService = this.mediaServiceRegistry.get(MediaType.BOOKS);
            const { newState, delta } = booksService.updateUserCustomDetails(userId, payload);
            this.statsService.updateUserPreComputedStatsWithDelta(userId, MediaType.BOOKS, payload.mediaId, delta);

            return newState;
        });
    }

    updateUserMedia({ userId, mediaType, mediaId, payload, activityCorrection }: MediaAction & Pick<UpdateUserMedia, "payload" | "activityCorrection">) {
        return withTransaction(() => {
            const loggedAt = "loggedAt" in payload ? payload.loggedAt : undefined;

            const timestamp = loggedAt ? `${loggedAt} 12:00:00` : undefined;
            if (timestamp) {
                this.updateHistoryService.deleteRecentInitialAdd(userId, mediaType, mediaId);
            }

            const mediaService = this.mediaServiceRegistry.get(mediaType);
            const { newState, media, delta, logPayload, statusLogPayload } = mediaService.updateUserMediaDetails(userId, mediaId, payload);

            // A preview request throws before committing, rolling back list and season updates too.
            const correction = this.activityService.correctActivityFromDelta({
                delta, userId, mediaId, mediaType, activityDate: timestamp, updateType: payload.type,
            }, activityCorrection);

            this.statsService.updateUserPreComputedStatsWithDelta(userId, mediaType, mediaId, delta);
            if (!correction?.keptHistory) {
                this.activityService.logActivityFromDelta({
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
                this.updateHistoryService.logUpdate({
                    userId,
                    mediaType,
                    timestamp,
                    media: loggedMedia,
                    updateType: payload.type,
                    payload: { old_value: logPayload.oldValue, new_value: logPayload.newValue },
                });
            }

            if (statusLogPayload) {
                this.updateHistoryService.logUpdate({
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
    }

    continueUserMedia({ userId, mediaType, mediaId }: MediaAction & { mediaType: ContinueMediaType }) {
        return withTransaction(() => {
            const item = getContinueItem(userId, mediaType, mediaId);
            const definition = getMediaDefinition(mediaType).continue;

            // Stale card must not restart title that was completed, paused, or removed elsewhere
            if (!item || item.status !== Status.IN_PROGRESS) {
                return { item: null, completed: false };
            }

            const payload = definition.getUpdate(item);
            if (!payload) return { item, completed: false };

            const { userMedia: state } = this.updateUserMedia({ userId, mediaType, mediaId, payload });
            const completed = state.status === Status.COMPLETED;

            return { item: completed ? null : getContinueItem(userId, mediaType, mediaId), completed };
        });
    }

    removeMediaFromList({ userId, mediaType, mediaId }: MediaAction) {
        return withTransaction(() => {
            const mediaService = this.mediaServiceRegistry.get(mediaType);

            const delta = mediaService.removeMediaFromUserList(userId, mediaId);
            this.updateHistoryService.deleteMediaUpdatesForUser(userId, mediaType, mediaId);
            this.notificationsService.deleteUserMediaNotifications(userId, mediaType, mediaId);
            this.statsService.updateUserPreComputedStatsWithDelta(userId, mediaType, mediaId, delta);
            this.activityService.deleteAssociatedActivities(userId, mediaType, mediaId);
            this.mediaOfYearRepository.deleteUserMediaPicks(userId, mediaType, mediaId);
        });
    }
}
