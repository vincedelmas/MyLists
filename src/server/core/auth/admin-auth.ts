import {serverEnv} from "@/server/env";
import {createHash, timingSafeEqual} from "node:crypto";
import {deleteCookie, getCookie, setCookie, sign, unsign} from "@orpc/server/helpers";


export const ADMIN_COOKIE_NAME = "myListsAdminToken";


export const ADMIN_COOKIE_OPTIONS = {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
} as const;


export const verifyAdminPassword = (password: string) => {
    const submitted = createHash("sha256").update(password).digest();
    const expected = createHash("sha256").update(serverEnv.ADMIN_PASSWORD).digest();

    return timingSafeEqual(submitted, expected);
};


export const setAdminCookie = async (resHeaders: Headers | undefined, userId: number) => {
    const ttlSeconds = serverEnv.ADMIN_TTL_COOKIE_MIN * 60;
    const token = await sign(`${userId}:${Date.now() + ttlSeconds * 1000}`, serverEnv.ADMIN_TOKEN_SECRET);

    setCookie(resHeaders, ADMIN_COOKIE_NAME, token, { ...ADMIN_COOKIE_OPTIONS, maxAge: ttlSeconds });
};


export const clearAdminCookie = (resHeaders: Headers | undefined) => {
    deleteCookie(resHeaders, ADMIN_COOKIE_NAME, ADMIN_COOKIE_OPTIONS);
};


export const isAdminAuthenticated = async (reqHeaders: Headers | undefined, currentUserId: number) => {
    const payload = await unsign(getCookie(reqHeaders, ADMIN_COOKIE_NAME), serverEnv.ADMIN_TOKEN_SECRET);
    if (!payload) return false;

    const [userId, exp] = payload.split(":");
    return userId === String(currentUserId) && Date.now() < Number(exp);
};
