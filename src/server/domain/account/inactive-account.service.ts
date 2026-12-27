import type {SearchType} from "@/shared/schemas/admin.schema";
import {WarningFailedPayload, WarningSentPayload} from "@/shared/types/inactive.types";
import {InactiveAccountRepository} from "@/server/domain/account/inactive-account.repository";


export class InactiveAccountService {
    constructor(private repository: typeof InactiveAccountRepository) {
    }

    getAdminOverview(data: SearchType) {
        return this.repository.getAdminOverview(data);
    }

    getWarningTargets(limit: number, maxRetries: number) {
        return this.repository.getWarningTargets(limit, maxRetries);
    }

    warningSent(payload: WarningSentPayload) {
        this.repository.warningSent(payload);
    }

    warningFailed(payload: WarningFailedPayload) {
        this.repository.warningFailed(payload);
    }

    markResurrectedUsers() {
        return this.repository.markResurrectedUsers();
    }

    findUserIdByTokenHash(warningTokenHash: string) {
        return this.repository.findUserIdByTokenHash(warningTokenHash)?.userId;
    }

    getDeletionTargets(maxRetries: number) {
        return this.repository.getDeletionTargets(maxRetries);
    }

    markAsDeleted(lifecycleId: number, userId: number, username: string) {
        return this.repository.markAsDeleted(lifecycleId, userId, username);
    }

    deleteRowsForUser(userId: number) {
        this.repository.deleteRowsForUser(userId);
    }
}
