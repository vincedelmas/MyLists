import type {SimpleSearch} from "@/shared/schemas/common.schema";
import {MediaType} from "@/shared/utils/enums";
import {Actor} from "@/server/authorization";
import {LogUpdateParams} from "@/shared/types/user-updates.types";
import {withTransaction} from "@/server/database/async-storage";
import {UpdateHistoryRepository} from "@/server/domain/tracking/update-history.repository";


export class UpdateHistoryService {
    constructor(private repository: typeof UpdateHistoryRepository) {
    }

    async getUserUpdates(userId: number, limit = 6) {
        return this.repository.getUserUpdates(userId, limit);
    }

    getUserMediaHistory(userId: number, mediaType: MediaType, mediaId: number) {
        return this.repository.getUserMediaHistory(userId, mediaType, mediaId);
    }

    deleteMediaUpdatesForUser(userId: number, mediaType: MediaType, mediaId: number) {
        this.repository.deleteMediaUpdatesForUser(userId, mediaType, mediaId);
    }

    deleteMediaUpdates(mediaType: MediaType, mediaIds: number[]) {
        return this.repository.deleteMediaUpdates(mediaType, mediaIds);
    }

    deleteRecentInitialAdd(userId: number, mediaType: MediaType, mediaId: number) {
        return this.repository.deleteRecentInitialAdd(userId, mediaType, mediaId);
    }

    async getUserUpdatesPaginated(filters: SimpleSearch, userId?: number) {
        return this.repository.getUserUpdatesPaginated(filters, userId)
    }

    async getFollowsUpdates(profileOwnerId: number, actor: Actor, limit = 10) {
        return this.repository.getFollowsUpdates(profileOwnerId, actor, limit);
    }

    deleteUserUpdates(userId: number, updateIds: number[], returnData: boolean) {
        return withTransaction(() => this.repository.deleteUserUpdates(userId, updateIds, returnData));
    }

    logUpdate({ userId, mediaType, media, updateType, payload, timestamp }: LogUpdateParams) {
        this.repository.logUpdate({ userId, mediaType, media, updateType, payload, timestamp });
    }
}
