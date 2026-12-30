import {serverEnv} from "@/server/env";
import {createHash, timingSafeEqual} from "node:crypto";
import {deleteCookie, getCookie, setCookie, sign, unsign} from "@orpc/server/helpers";


const isSecureCookie = () => serverEnv.VITE_BASE_URL.startsWith("https://");


export const getAdminCookieName = () => {
    return isSecureCookie() ? "__Host-myListsAdminToken" : "myListsAdminToken";
};


export const getAdminCookieOptions = () => ({
    path: "/",
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isSecureCookie(),
});


export const verifyAdminPassword = (password: string) => {
    const submitted = createHash("sha256").update(password).digest();
    const expected = createHash("sha256").update(serverEnv.ADMIN_PASSWORD).digest();

    return timingSafeEqual(submitted, expected);
};


export const setAdminCookie = async (resHeaders: Headers | undefined, userId: number, sessionId: string) => {
    const ttlSeconds = serverEnv.ADMIN_TTL_COOKIE_MIN * 60;
    const token = await sign(`${userId}:${sessionId}:${Date.now() + ttlSeconds * 1000}`, serverEnv.ADMIN_TOKEN_SECRET);

    setCookie(resHeaders, getAdminCookieName(), token, { ...getAdminCookieOptions(), maxAge: ttlSeconds });
};


export const clearAdminCookie = (resHeaders: Headers | undefined) => {
    deleteCookie(resHeaders, getAdminCookieName(), getAdminCookieOptions());
};


export const isAdminAuthenticated = async (reqHeaders: Headers | undefined, currUserId: number, currSessionId: string) => {
    const payload = await unsign(getCookie(reqHeaders, getAdminCookieName()), serverEnv.ADMIN_TOKEN_SECRET);
    if (!payload) return false;

    const parts = payload.split(":");
    if (parts.length !== 3) return false;

    const [userId, sessionId, exp] = parts;
    return userId === String(currUserId) && sessionId === currSessionId && Date.now() < Number(exp);
};
