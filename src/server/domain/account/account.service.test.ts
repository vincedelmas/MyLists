import {describe, expect, it, vi} from "vitest";
import {AccountService} from "@/server/domain/account/account.service";
import {AccountRepository} from "@/server/domain/account/account.repository";
import {InactiveAccountService} from "@/server/domain/account/inactive-account.service";


vi.mock("@/server/database/async-storage", () => ({
    withTransaction: <T>(action: () => T) => action(),
}));


const createService = () => {
    const accountRepository = {
        deleteUserAccount: vi.fn().mockReturnValue(undefined),
    } as unknown as typeof AccountRepository;

    const inactiveAccountService = {
        markAsDeleted: vi.fn().mockReturnValue(true),
        deleteRowsForUser: vi.fn().mockReturnValue(undefined),
    } as unknown as InactiveAccountService;

    return {
        accountRepository,
        inactiveAccountService,
        service: new AccountService(accountRepository, inactiveAccountService),
    };
};


describe("AccountService.deleteUserAccount", () => {
    it("deletes manual accounts after removing inactive account lifecycle rows", async () => {
        const { service, accountRepository, inactiveAccountService } = createService();

        await expect(service.deleteUserAccount({ type: "manual", userId: 42 })).toBe(true);

        expect(accountRepository.deleteUserAccount).toHaveBeenCalledOnce();
        expect(accountRepository.deleteUserAccount).toHaveBeenCalledWith(42);
        expect(inactiveAccountService.markAsDeleted).not.toHaveBeenCalled();
        expect(inactiveAccountService.deleteRowsForUser).toHaveBeenCalledOnce();
        expect(inactiveAccountService.deleteRowsForUser).toHaveBeenCalledWith(42);
    });

    it("deletes inactive accounts only after the lifecycle row is marked as deleted", async () => {
        const { service, accountRepository, inactiveAccountService } = createService();

        await expect(service.deleteUserAccount({
            userId: 42,
            lifecycleId: 7,
            type: "inactive",
            username: "inactive-user",
        })).toBe(true);

        expect(accountRepository.deleteUserAccount).toHaveBeenCalledOnce();
        expect(accountRepository.deleteUserAccount).toHaveBeenCalledWith(42);
        expect(inactiveAccountService.markAsDeleted).toHaveBeenCalledOnce();
        expect(inactiveAccountService.deleteRowsForUser).not.toHaveBeenCalled();
        expect(inactiveAccountService.markAsDeleted).toHaveBeenCalledWith(7, 42, "inactive-user");
    });

    it("does not delete inactive accounts when the lifecycle row cannot be marked as deleted", async () => {
        const { service, accountRepository, inactiveAccountService } = createService();
        vi.mocked(inactiveAccountService.markAsDeleted).mockReturnValue(false);

        await expect(service.deleteUserAccount({
            userId: 42,
            lifecycleId: 7,
            type: "inactive",
            username: "active-again-user",
        })).toBe(false);

        expect(accountRepository.deleteUserAccount).not.toHaveBeenCalled();
        expect(inactiveAccountService.markAsDeleted).toHaveBeenCalledOnce();
        expect(inactiveAccountService.markAsDeleted).toHaveBeenCalledWith(7, 42, "active-again-user");
    });
});
