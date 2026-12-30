import {afterEach, beforeEach, describe, expect, it, vi} from "bun:test";
import {getAdminCookieName, isAdminAuthenticated, setAdminCookie, verifyAdminPassword} from "./admin-auth";


const mockEnv = vi.hoisted(() => ({
    VITE_BASE_URL: "http://localhost:3000",
    ADMIN_PASSWORD: "test-admin-password",
    ADMIN_TOKEN_SECRET: "test-admin-signing-secret-for-unit-tests",
    ADMIN_TTL_COOKIE_MIN: 10,
}));

vi.mock("@/server/env", () => ({ serverEnv: mockEnv }));


const toRequestHeaders = (resHeaders: Headers) => {
    const setCookie = resHeaders.get("set-cookie");
    const pair = setCookie?.split(";")[0];
    return new Headers(pair ? { cookie: pair } : {});
};


describe("admin step-up cookies", () => {
    beforeEach(() => {
        mockEnv.VITE_BASE_URL = "http://localhost:3000";
        vi.useFakeTimers();
        vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    });

    afterEach(() => { vi.useRealTimers(); });

    it("requires the separate admin password", () => {
        expect(verifyAdminPassword("test-admin-password")).toBe(true);
        expect(verifyAdminPassword("wrong-password")).toBe(false);
    });

    it("issues an HttpOnly cookie bound to user and session", async () => {
        const resHeaders = new Headers();
        await setAdminCookie(resHeaders, 1, "sess-1");

        const cookieName = getAdminCookieName();
        const setCookie = resHeaders.get("set-cookie");
        expect(setCookie).toContain(`${cookieName}=`);
        expect(setCookie).toContain("HttpOnly");
        expect(setCookie).toContain("SameSite=Lax");
        expect(setCookie).toContain("Max-Age=600");

        const reqHeaders = toRequestHeaders(resHeaders);
        expect(await isAdminAuthenticated(reqHeaders, 1, "sess-1")).toBe(true);
        expect(await isAdminAuthenticated(reqHeaders, 2, "sess-1")).toBe(false);
        expect(await isAdminAuthenticated(reqHeaders, 1, "sess-2")).toBe(false);
    });

    it("uses __Host- prefix and Secure attribute when VITE_BASE_URL is HTTPS", async () => {
        mockEnv.VITE_BASE_URL = "https://mylists.info";
        const resHeaders = new Headers();
        await setAdminCookie(resHeaders, 1, "sess-1");

        const setCookie = resHeaders.get("set-cookie");
        expect(setCookie).toContain("__Host-myListsAdminToken=");
        expect(setCookie).toContain("Secure");
        expect(await isAdminAuthenticated(toRequestHeaders(resHeaders), 1, "sess-1")).toBe(true);
    });

    it("rejects the cookie at its expiry even if the client keeps sending it", async () => {
        const resHeaders = new Headers();
        await setAdminCookie(resHeaders, 1, "sess-1");
        vi.advanceTimersByTime(10 * 60 * 1000);

        expect(await isAdminAuthenticated(toRequestHeaders(resHeaders), 1, "sess-1")).toBe(false);
    });

    it("rejects changes to the user, session, or expiry without a new signature", async () => {
        const resHeaders = new Headers();
        await setAdminCookie(resHeaders, 1, "sess-1");
        const cookieName = getAdminCookieName();
        const cookieHeader = toRequestHeaders(resHeaders).get("cookie")!;
        const token = decodeURIComponent(cookieHeader.slice(`${cookieName}=`.length));

        const tamperedUser = new Headers({ cookie: `${cookieName}=${encodeURIComponent(token.replace(/^1:/, "2:"))}` });
        expect(await isAdminAuthenticated(tamperedUser, 2, "sess-1")).toBe(false);

        const tamperedSession = new Headers({ cookie: `${cookieName}=${encodeURIComponent(token.replace(":sess-1:", ":sess-2:"))}` });
        expect(await isAdminAuthenticated(tamperedSession, 1, "sess-2")).toBe(false);

        const tamperedExpiry = new Headers({
            cookie: `${cookieName}=${encodeURIComponent(token.replace(/:\d+\./, `:${Date.now() + 60 * 60 * 1000}.`))}`,
        });
        expect(await isAdminAuthenticated(tamperedExpiry, 1, "sess-1")).toBe(false);
    });

    it.each([undefined, "not-a-token", "1:sess-1:9999999999999.forged-signature"])("rejects a missing or forged cookie: %s", async (value) => {
        const cookieName = getAdminCookieName();
        const reqHeaders = new Headers(value ? { cookie: `${cookieName}=${value}` } : {});
        expect(await isAdminAuthenticated(reqHeaders, 1, "sess-1")).toBe(false);
    });
});
