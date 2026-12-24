import {beforeEach, describe, expect, it, vi} from "vitest";
import {call} from "@orpc/server";
import {APIError} from "better-auth/api";
import {RoleType} from "@/shared/utils/enums";
import {DEFAULT_ERROR_MESSAGE} from "@/shared/utils/constants";


const mocks = vi.hoisted(() => ({
    getSession: vi.fn(),
    verifyPassword: vi.fn(),
    updateUserLastSeen: vi.fn(),
    getAccountSecurity: vi.fn(),
    deleteUserAccount: vi.fn(),
    clearAdminCookie: vi.fn(),
    reqHeaders: new Headers({ cookie: "session=test" }),
    resHeaders: new Headers(),
}));

vi.mock("@/server/core/auth/auth", () => ({
    auth: { api: { getSession: mocks.getSession, verifyPassword: mocks.verifyPassword } },
}));
vi.mock("@/server/core/logger", () => ({
    logger: { warn: vi.fn(), error: vi.fn() },
}));
vi.mock("@/server/core/container", () => ({
    getContainer: async () => ({
        cacheManager: {},
        services: {
            account: {
                updateUserLastSeen: mocks.updateUserLastSeen,
                getAccountSecurity: mocks.getAccountSecurity,
                deleteUserAccount: mocks.deleteUserAccount,
            },
        },
    }),
}));
vi.mock("@/server/core/auth/admin-auth", () => ({
    clearAdminCookie: mocks.clearAdminCookie,
    isAdminAuthenticated: vi.fn(),
}));
vi.mock("@/server/core/images/image-saver", () => ({ saveUploadedImage: vi.fn() }));
vi.mock("@/server/database/async-storage", () => ({ withTransaction: vi.fn() }));


const { settingsRouter } = await import("@/server/rpc/routers/settings.router");

const authedContext = () => ({ reqHeaders: mocks.reqHeaders, resHeaders: mocks.resHeaders });


beforeEach(() => {
    vi.resetAllMocks();
    mocks.resHeaders = new Headers();
    mocks.updateUserLastSeen.mockResolvedValue(undefined);
    mocks.getSession.mockResolvedValue({
        user: { id: "42", name: "alice", role: RoleType.USER, ratingSystem: "score" },
    });
    mocks.getAccountSecurity.mockReturnValue({ hasPassword: true, providers: [] });
    mocks.verifyPassword.mockResolvedValue({ status: true });
    mocks.deleteUserAccount.mockReturnValue(true);
});

describe("account deletion password verification", () => {
    it.each([undefined, {}, { currentPassword: "" }])("rejects a missing or empty password: %j", async (input) => {
        await expect(call(settingsRouter.deleteAccount, input as never, { context: authedContext() })).rejects.toThrow();
        expect(mocks.verifyPassword).not.toHaveBeenCalled();
        expect(mocks.deleteUserAccount).not.toHaveBeenCalled();
        expect(mocks.clearAdminCookie).not.toHaveBeenCalled();
    });

    it("rejects an incorrect password without deleting the account", async () => {
        mocks.verifyPassword.mockRejectedValue(new APIError("BAD_REQUEST", { code: "INVALID_PASSWORD" }));

        await expect(call(settingsRouter.deleteAccount, { currentPassword: "wrong" }, { context: authedContext() }))
            .rejects.toMatchObject({ code: "VALIDATION_ERROR", data: { field: "currentPassword" }, message: "Current password incorrect" });
        expect(mocks.deleteUserAccount).not.toHaveBeenCalled();
        expect(mocks.clearAdminCookie).not.toHaveBeenCalled();
    });

    it("does not delete the account when verification fails unexpectedly", async () => {
        mocks.verifyPassword.mockRejectedValue(new Error("Verification unavailable"));

        await expect(call(settingsRouter.deleteAccount, { currentPassword: "password" }, { context: authedContext() }))
            .rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR", message: DEFAULT_ERROR_MESSAGE });
        expect(mocks.deleteUserAccount).not.toHaveBeenCalled();
        expect(mocks.clearAdminCookie).not.toHaveBeenCalled();
    });

    it("verifies the session user's password before deleting their account", async () => {
        const verification = Promise.withResolvers<{ status: boolean }>();
        mocks.verifyPassword.mockReturnValue(verification.promise);

        const deletion = call(settingsRouter.deleteAccount, { currentPassword: " password " }, { context: authedContext() });
        await vi.waitFor(() => {
            expect(mocks.verifyPassword).toHaveBeenCalledWith({
                headers: mocks.reqHeaders,
                body: { password: " password " },
            });
        });
        expect(mocks.deleteUserAccount).not.toHaveBeenCalled();

        verification.resolve({ status: true });
        await expect(deletion).resolves.toBe(true);
        expect(mocks.deleteUserAccount).toHaveBeenCalledExactlyOnceWith({ userId: 42, type: "manual" });
        expect(mocks.clearAdminCookie).toHaveBeenCalledExactlyOnceWith(mocks.resHeaders);
    });
});


describe("OAuth account deletion", () => {
    it.each(["google", "github"])("deletes an OAuth-only %s account without a password", async (provider) => {
        mocks.getAccountSecurity.mockReturnValue({ hasPassword: false, providers: [provider] });
        await expect(call(settingsRouter.deleteAccount, { confirmation: "DELETE" }, { context: authedContext() })).resolves.toBe(true);
        expect(mocks.getAccountSecurity).toHaveBeenCalledWith(42);
        expect(mocks.verifyPassword).not.toHaveBeenCalled();
        expect(mocks.deleteUserAccount).toHaveBeenCalledExactlyOnceWith({ userId: 42, type: "manual" });
    });

    it.each([undefined, "", "delete", "DELETE ", "wrong"])("rejects an invalid OAuth deletion confirmation: %j", async (confirmation) => {
        mocks.getAccountSecurity.mockReturnValue({ hasPassword: false, providers: ["google"] });
        await expect(call(settingsRouter.deleteAccount, { confirmation }, { context: authedContext() })).rejects.toMatchObject({
            code: "VALIDATION_ERROR", data: { field: "confirmation" }, message: "Type DELETE to confirm account deletion.",
        });
        expect(mocks.deleteUserAccount).not.toHaveBeenCalled();
        expect(mocks.clearAdminCookie).not.toHaveBeenCalled();
    });

    it("still requires a password when an OAuth account also has a local password", async () => {
        mocks.getAccountSecurity.mockReturnValue({ hasPassword: true, providers: ["google"] });
        await expect(call(settingsRouter.deleteAccount, { confirmation: "DELETE" }, { context: authedContext() }))
            .rejects.toThrow("Current password is required");
        expect(mocks.deleteUserAccount).not.toHaveBeenCalled();
    });

    it("does not allow passwordless deletion without a linked OAuth provider", async () => {
        mocks.getAccountSecurity.mockReturnValue({ hasPassword: false, providers: [] });
        await expect(call(settingsRouter.deleteAccount, { confirmation: "DELETE" }, { context: authedContext() }))
            .rejects.toThrow("Current password is required");
        expect(mocks.deleteUserAccount).not.toHaveBeenCalled();
    });
});
