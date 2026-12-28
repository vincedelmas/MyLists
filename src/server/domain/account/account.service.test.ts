import {beforeEach, describe, expect, it, vi} from "vitest";
import {AccountRepository} from "@/server/domain/account/account.repository";


const mocks = vi.hoisted(() => ({
    markAsDeleted: vi.fn(),
    deleteRowsForUser: vi.fn(),
}));


vi.mock("@/server/database/async-storage", () => ({
    withTransaction: <T>(action: () => T) => action(),
}));
vi.mock("@/server/domain/account/inactive-account.mutations", () => ({
    markAsDeleted: mocks.markAsDeleted,
    deleteRowsForUser: mocks.deleteRowsForUser,
}));


const { AccountService } = await import("@/server/domain/account/account.service");


const createService = () => {
    const accountRepository = {
        deleteUserAccount: vi.fn().mockReturnValue(undefined),
    } as unknown as typeof AccountRepository;

    return {
        accountRepository,
        service: new AccountService(accountRepository),
    };
};


describe("AccountService.deleteUserAccount", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.markAsDeleted.mockReturnValue(true);
    });

    it("deletes manual accounts after removing inactive account lifecycle rows", () => {
        const { service, accountRepository } = createService();

        expect(service.deleteUserAccount({ type: "manual", userId: 42 })).toBe(true);

        expect(accountRepository.deleteUserAccount).toHaveBeenCalledOnce();
        expect(accountRepository.deleteUserAccount).toHaveBeenCalledWith(42);
        expect(mocks.markAsDeleted).not.toHaveBeenCalled();
        expect(mocks.deleteRowsForUser).toHaveBeenCalledOnce();
        expect(mocks.deleteRowsForUser).toHaveBeenCalledWith(42);
    });

    it("deletes inactive accounts only after the lifecycle row is marked as deleted", () => {
        const { service, accountRepository } = createService();

        expect(service.deleteUserAccount({
            userId: 42,
            lifecycleId: 7,
            type: "inactive",
            username: "inactive-user",
        })).toBe(true);

        expect(accountRepository.deleteUserAccount).toHaveBeenCalledOnce();
        expect(accountRepository.deleteUserAccount).toHaveBeenCalledWith(42);
        expect(mocks.markAsDeleted).toHaveBeenCalledOnce();
        expect(mocks.deleteRowsForUser).not.toHaveBeenCalled();
        expect(mocks.markAsDeleted).toHaveBeenCalledWith(7, 42, "inactive-user");
    });

    it("does not delete inactive accounts when the lifecycle row cannot be marked as deleted", () => {
        const { service, accountRepository } = createService();
        mocks.markAsDeleted.mockReturnValue(false);

        expect(service.deleteUserAccount({
            userId: 42,
            lifecycleId: 7,
            type: "inactive",
            username: "active-again-user",
        })).toBe(false);

        expect(accountRepository.deleteUserAccount).not.toHaveBeenCalled();
        expect(mocks.markAsDeleted).toHaveBeenCalledOnce();
        expect(mocks.markAsDeleted).toHaveBeenCalledWith(7, 42, "active-again-user");
    });
});
