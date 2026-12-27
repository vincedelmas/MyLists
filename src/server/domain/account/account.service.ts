import {user} from "@/server/database/schema";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {CacheManager} from "@/server/core/cache/cache-manager";
import {withTransaction} from "@/server/database/async-storage";
import {AccountRepository} from "@/server/domain/account/account.repository";
import {InactiveAccountService} from "@/server/domain/account/inactive-account.service";


type DeleteUserAccountPayload =
    | { type: "manual"; userId: number }
    | { type: "inactive"; userId: number; lifecycleId: number; username: string };


const LAST_SEEN_CACHE_KEY = "lastSeen";
const UPDATE_THRESHOLD_MS = 5 * 60 * 1000;


export class AccountService {
    constructor(
        private repository: typeof AccountRepository,
        private inactiveAccountService: InactiveAccountService,
    ) {
    }

    getAccountSecurity(userId: number) {
        return this.repository.getAccountSecurity(userId);
    }

    async updateUserLastSeen(cacheManager: CacheManager, userId: number) {
        const cacheKey = `${LAST_SEEN_CACHE_KEY}:${userId}`;
        if (await cacheManager.get(cacheKey)) return;
        await cacheManager.set(cacheKey, true, UPDATE_THRESHOLD_MS);

        return this.repository.updateUserLastSeen(userId);
    }

    deleteNonActivatedOldUsers() {
        return this.repository.deleteNonActivatedOldUsers();
    }

    deleteUserAccount(payload: DeleteUserAccountPayload) {
        return withTransaction(() => {
            if (payload.type === "manual") {
                this.inactiveAccountService.deleteRowsForUser(payload.userId);
            }

            if (payload.type === "inactive") {
                const markedDeleted = this.inactiveAccountService.markAsDeleted(payload.lifecycleId, payload.userId, payload.username);
                if (!markedDeleted) return false;
            }

            this.repository.deleteUserAccount(payload.userId);
            return true;
        });
    }

    async getMinimalUserSettings(userId: number) {
        return this.repository.getMinimalUserSettings(userId);
    }

    updateUserSettings(userId: number, payload: Partial<typeof user.$inferInsert>) {
        this.repository.updateUserSettings(userId, payload);
    }

    async updateShowOnboarding(userId: number) {
        await this.repository.updateShowOnboarding(userId);
    }

    async updateFeatureFlag(userId: number) {
        return this.repository.updateFeatureFlag(userId);
    }

    async getUserByUsername(username: string) {
        return this.repository.findByUsername(username);
    }

    async getUserById(userId: number) {
        return this.repository.findById(userId);
    }

    findUserByName(name: string) {
        const isUsernameTaken = this.repository.findUserByName(name);
        if (isUsernameTaken) {
            throw rpcErrors.VALIDATION_ERROR({
                data: { field: "username" },
                message: "Invalid username. Please select another one.",
            });
        }
    }

}
