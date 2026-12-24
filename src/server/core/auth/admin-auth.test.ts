import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {ADMIN_COOKIE_NAME, isAdminAuthenticated, setAdminCookie, verifyAdminPassword} from "./admin-auth";


vi.mock("@/server/env", () => ({ serverEnv: {
    ADMIN_PASSWORD: "test-admin-password",
    ADMIN_TOKEN_SECRET: "test-admin-signing-secret-for-unit-tests",
    ADMIN_TTL_COOKIE_MIN: 10,
} }));


const toRequestHeaders = (resHeaders: Headers) => {
    const setCookie = resHeaders.get("set-cookie");
    const pair = setCookie?.split(";")[0];
    return new Headers(pair ? { cookie: pair } : {});
};


describe("admin step-up cookies", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    });

    afterEach(() => { vi.useRealTimers(); });

    it("requires the separate admin password", async () => {
        expect(await verifyAdminPassword("test-admin-password")).toBe(true);
        expect(await verifyAdminPassword("wrong-password")).toBe(false);
    });

    it("issues an HttpOnly cookie that authenticates only its user", async () => {
        const resHeaders = new Headers();
        await setAdminCookie(resHeaders, 1);

        const setCookie = resHeaders.get("set-cookie");
        expect(setCookie).toContain(`${ADMIN_COOKIE_NAME}=`);
        expect(setCookie).toContain("HttpOnly");
        expect(setCookie).toContain("SameSite=Lax");
        expect(setCookie).toContain("Max-Age=600");

        const reqHeaders = toRequestHeaders(resHeaders);
        expect(await isAdminAuthenticated(reqHeaders, 1)).toBe(true);
        expect(await isAdminAuthenticated(reqHeaders, 2)).toBe(false);
    });

    it("rejects the cookie at its expiry even if the client keeps sending it", async () => {
        const resHeaders = new Headers();
        await setAdminCookie(resHeaders, 1);
        vi.advanceTimersByTime(10 * 60 * 1000);

        expect(await isAdminAuthenticated(toRequestHeaders(resHeaders), 1)).toBe(false);
    });

    it("rejects changes to the user or expiry without a new signature", async () => {
        const resHeaders = new Headers();
        await setAdminCookie(resHeaders, 1);
        const cookieHeader = toRequestHeaders(resHeaders).get("cookie")!;
        const token = decodeURIComponent(cookieHeader.slice(`${ADMIN_COOKIE_NAME}=`.length));

        const tamperedUser = new Headers({ cookie: `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token.replace(/^1:/, "2:"))}` });
        expect(await isAdminAuthenticated(tamperedUser, 2)).toBe(false);

        const tamperedExpiry = new Headers({
            cookie: `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token.replace(/:\d+\./, `:${Date.now() + 60 * 60 * 1000}.`))}`,
        });
        expect(await isAdminAuthenticated(tamperedExpiry, 1)).toBe(false);
    });

    it.each([undefined, "not-a-token", "1:9999999999999.forged-signature"])("rejects a missing or forged cookie: %s", async (value) => {
        const reqHeaders = new Headers(value ? { cookie: `${ADMIN_COOKIE_NAME}=${value}` } : {});
        expect(await isAdminAuthenticated(reqHeaders, 1)).toBe(false);
    });
});
