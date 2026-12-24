import type {SearchType} from "@/shared/schemas/admin.schema";
import {WarningFailedPayload, WarningSentPayload} from "@/shared/types/inactive.types";
import {InactiveAccountRepository} from "@/server/domain/account/inactive-account.repository";


export class InactiveAccountService {
    constructor(private repository: typeof InactiveAccountRepository) {
    }

    async getAdminOverview(data: SearchType) {
        return this.repository.getAdminOverview(data);
    }

    async getWarningTargets(limit: number, maxRetries: number) {
        return this.repository.getWarningTargets(limit, maxRetries);
    }

    async warningSent(payload: WarningSentPayload) {
        return this.repository.warningSent(payload);
    }

    async warningFailed(payload: WarningFailedPayload) {
        return this.repository.warningFailed(payload);
    }

    async markResurrectedUsers() {
        return this.repository.markResurrectedUsers();
    }

    async findUserIdByTokenHash(warningTokenHash: string) {
        const row = await this.repository.findUserIdByTokenHash(warningTokenHash);
        return row?.userId;
    }

    async getDeletionTargets(maxRetries: number) {
        return this.repository.getDeletionTargets(maxRetries);
    }

    markAsDeleted(lifecycleId: number, userId: number, username: string) {
        return this.repository.markAsDeleted(lifecycleId, userId, username);
    }

    deleteRowsForUser(userId: number) {
        return this.repository.deleteRowsForUser(userId);
    }
}
