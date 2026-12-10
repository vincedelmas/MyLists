import {useAuth} from "@/lib/client/hooks/use-auth";
import {useEffect, useSyncExternalStore} from "react";
import {useQueryClient, type QueryClient} from "@tanstack/react-query";
import type {ClientEventAchievementCode, UnlockedAchievementToast} from "@/lib/types/achievements.types";
import {getRecentUnlockedAchievements, postUnlockClientAchievement} from "@/lib/server/functions/user-achievements";


type Listener = (items: UnlockedAchievementToast[], overflowCount: number) => void;


const SYNC_COOLDOWN_MS = 60_000;
const CLIENT_ACH_STORAGE_PREFIX = "mylists:client-achievements:";
const SOUND_MUTED_STORAGE_KEY = "mylists:achievement-sound-muted";
const LAST_SEEN_STORAGE_PREFIX = "mylists:achievements-last-seen:";
const TOASTED_CODES_STORAGE_PREFIX = "mylists:achievements-toasted:";

const listeners = new Set<Listener>();
const inFlightRequests = new Set<string>();
const soundListeners = new Set<() => void>();
const toastedThisSession = new Set<string>();

let activeSessionUserId: number | null = null;
let lastSyncAt = 0;
let sessionGeneration = 0;
let syncInFlightGeneration: number | null = null;
let sharedAudioContext: AudioContext | null = null;


const ensureSessionUser = (userId: number) => {
    if (activeSessionUserId === userId) return;
    activeSessionUserId = userId;
    sessionGeneration += 1;
    lastSyncAt = 0;
    toastedThisSession.clear();
};


export const resetAchievementSession = () => {
    activeSessionUserId = null;
    sessionGeneration += 1;
    lastSyncAt = 0;
    toastedThisSession.clear();
};


export const invalidateAchievementQueries = (queryClient: QueryClient) => {
    void queryClient.invalidateQueries({ queryKey: ["achievementPage"] });
    void queryClient.invalidateQueries({ queryKey: ["hof"] });
    void queryClient.invalidateQueries({ queryKey: ["userStats"] });
    void queryClient.invalidateQueries({
        predicate: (query) => query.queryKey[0] === "profile" && query.queryKey.length === 2 && query.queryKey[1] !== "random-public",
    });
};


const readPersistedToastedCodes = (userId: number): Set<string> => {
    if (typeof window === "undefined") return new Set();
    try {
        const raw = window.localStorage.getItem(`${TOASTED_CODES_STORAGE_PREFIX}${userId}`);
        if (!raw) return new Set();
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? new Set(parsed.filter((item): item is string => typeof item === "string")) : new Set();
    }
    catch {
        return new Set();
    }
};


const writePersistedToastedCodes = (userId: number, codes: Set<string>) => {
    if (typeof window === "undefined") return;
    try {
        const key = `${TOASTED_CODES_STORAGE_PREFIX}${userId}`;
        if (codes.size === 0) {
            window.localStorage.removeItem(key);
        }
        else {
            window.localStorage.setItem(key, JSON.stringify([...codes].slice(-200)));
        }
    }
    catch {
        // Ignore storage quota / private mode errors
    }
};


const readCompletedClientCodes = (userId: number): Set<string> => {
    if (typeof window === "undefined") return new Set();
    try {
        const raw = window.localStorage.getItem(`${CLIENT_ACH_STORAGE_PREFIX}${userId}`);
        if (!raw) return new Set();
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? new Set(parsed.filter((item): item is string => typeof item === "string")) : new Set();
    }
    catch {
        return new Set();
    }
};


const markCompletedClientCode = (userId: number, codeName: string) => {
    if (typeof window === "undefined") return;
    try {
        const existing = readCompletedClientCodes(userId);
        existing.add(codeName);
        window.localStorage.setItem(`${CLIENT_ACH_STORAGE_PREFIX}${userId}`, JSON.stringify([...existing]));
    }
    catch {
        // Ignore storage quota / private mode errors
    }
};


const readLastSeenAt = (userId: number): string | null => {
    if (typeof window === "undefined") return null;
    try {
        return window.localStorage.getItem(`${LAST_SEEN_STORAGE_PREFIX}${userId}`);
    }
    catch {
        return null;
    }
};


const writeLastSeenAt = (userId: number, timestamp: string) => {
    if (typeof window === "undefined") return;
    try {
        window.localStorage.setItem(`${LAST_SEEN_STORAGE_PREFIX}${userId}`, timestamp);
    }
    catch {
        // Ignore storage quota / private mode errors
    }
};


const isAchievementSoundMuted = () => {
    if (typeof window === "undefined") return true;
    try {
        return window.localStorage.getItem(SOUND_MUTED_STORAGE_KEY) !== "0";
    }
    catch {
        return true;
    }
};


export const toggleAchievementSoundMuted = () => {
    const nextMuted = !isAchievementSoundMuted();
    try {
        window.localStorage.setItem(SOUND_MUTED_STORAGE_KEY, nextMuted ? "1" : "0");
    }
    catch {
        // Ignore storage errors
    }
    for (const listener of soundListeners) {
        listener();
    }
    return nextMuted;
};


const subscribeSoundMuted = (listener: () => void) => {
    soundListeners.add(listener);
    return () => {
        soundListeners.delete(listener);
    };
};


export const useAchievementSoundMuted = () => {
    return useSyncExternalStore(subscribeSoundMuted, isAchievementSoundMuted, () => true);
};


export const playAchievementUnlockSound = (isSpecial: boolean) => {
    if (typeof window === "undefined" || isAchievementSoundMuted()) return;
    if ("userActivation" in navigator && !navigator.userActivation.hasBeenActive) return;

    try {
        const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;

        if (!sharedAudioContext) sharedAudioContext = new AudioCtx();
        const ctx = sharedAudioContext;

        const playNotes = () => {
            const now = ctx.currentTime;
            const filter = ctx.createBiquadFilter();

            filter.type = "lowpass";
            filter.connect(ctx.destination);
            filter.frequency.setValueAtTime(3600, now);

            const notes = isSpecial
                ? [
                    { freq: 587.33, offset: 0, duration: 0.42, peak: 0.09 },
                    { freq: 739.99, offset: 0.075, duration: 0.45, peak: 0.095 },
                    { freq: 880.0, offset: 0.15, duration: 0.55, peak: 0.105 },
                    { freq: 1318.51, offset: 0.23, duration: 0.78, peak: 0.11 },
                ]
                : [
                    { freq: 659.25, offset: 0, duration: 0.36, peak: 0.095 },
                    { freq: 987.77, offset: 0.095, duration: 0.58, peak: 0.11 },
                ];

            for (const note of notes) {
                const gain = ctx.createGain();
                const start = now + note.offset;

                gain.gain.setValueAtTime(0.0001, start);
                gain.gain.linearRampToValueAtTime(note.peak, start + 0.014);
                gain.gain.exponentialRampToValueAtTime(0.0001, start + note.duration);

                gain.connect(filter);
                const fundamental = ctx.createOscillator();

                fundamental.type = "sine";
                fundamental.frequency.setValueAtTime(note.freq, start);

                fundamental.connect(gain);
                fundamental.start(start);
                fundamental.stop(start + note.duration + 0.02);

                const overtoneGain = ctx.createGain();
                overtoneGain.gain.setValueAtTime(0.0001, start);
                overtoneGain.gain.linearRampToValueAtTime(note.peak * 0.22, start + 0.012);
                overtoneGain.gain.exponentialRampToValueAtTime(0.0001, start + note.duration * 0.7);

                overtoneGain.connect(filter);
                const overtone = ctx.createOscillator();

                overtone.type = "triangle";
                overtone.frequency.setValueAtTime(note.freq * 2, start);

                overtone.connect(overtoneGain);
                overtone.start(start);
                overtone.stop(start + note.duration + 0.02);
            }
        };

        if (ctx.state === "suspended") {
            void ctx.resume().then(() => {
                if (ctx.state === "running") playNotes();
            }).catch(() => {
            });
        }
        else {
            playNotes();
        }
    }
    catch {
        // Ignore audio playback errors when blocked by browser autoplay policy
    }
};


export const subscribeAchievementToasts = (listener: Listener) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};


const KONAMI_SEQUENCE = [
    "ArrowUp",
    "ArrowUp",
    "ArrowDown",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "ArrowLeft",
    "ArrowRight",
    "b",
    "a",
] as const;


export const useClientAchievement = (codeName: ClientEventAchievementCode) => {
    const { currentUser } = useAuth();
    const queryClient = useQueryClient();

    useEffect(() => {
        if (!currentUser?.id) return;
        void triggerClientAchievement(codeName, queryClient, currentUser.id);
    }, [codeName, currentUser?.id, queryClient]);
};


export const useKonamiCodeAchievement = () => {
    const { currentUser } = useAuth();
    const queryClient = useQueryClient();

    useEffect(() => {
        const userId = currentUser?.id;
        if (!userId) return;

        let index = 0;
        const onKeyDown = (ev: KeyboardEvent) => {
            const target = ev.target as HTMLElement | null;
            if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) {
                return;
            }

            if (!ev.key) return;
            const key = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
            if (key === KONAMI_SEQUENCE[index]) {
                index += 1;
                if (index === KONAMI_SEQUENCE.length) {
                    index = 0;
                    void triggerClientAchievement("secret_konami_code", queryClient, userId);
                }
            }
            else if (index === 2 && key === KONAMI_SEQUENCE[0]) {
                index = 2;
            }
            else {
                index = key === KONAMI_SEQUENCE[0] ? 1 : 0;
            }
        };

        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [currentUser?.id, queryClient]);
};


export const enqueueAchievementToasts = (
    items: UnlockedAchievementToast[],
    overflowCount: number,
    userId?: number,
    extraSeenCodes?: string[],
) => {
    const targetUserId = userId ?? activeSessionUserId;
    const codesToRecord = [
        ...items.map((item) => item.codeName),
        ...(extraSeenCodes ?? []),
    ];

    if (codesToRecord.length > 0) {
        const persisted = targetUserId !== null ? readPersistedToastedCodes(targetUserId) : null;

        for (const codeName of codesToRecord) {
            toastedThisSession.add(codeName);
            persisted?.add(codeName);
        }

        if (targetUserId !== null && persisted) {
            writePersistedToastedCodes(targetUserId, persisted);
        }
    }

    if (items.length === 0) return;

    for (const listener of listeners) {
        listener(items, overflowCount);
    }
};


export const syncRecentAchievements = async (userId: number, queryClient: QueryClient, force = false) => {
    if (typeof window === "undefined") return;
    ensureSessionUser(userId);
    const generation = sessionGeneration;
    if (syncInFlightGeneration === generation) return;

    const now = Date.now();
    if (!force && now - lastSyncAt < SYNC_COOLDOWN_MS) return;

    const previousSyncAt = lastSyncAt;
    syncInFlightGeneration = generation;
    lastSyncAt = now;

    try {
        const since = readLastSeenAt(userId);
        const excludeCodes = since
            ? [...new Set([...toastedThisSession, ...readPersistedToastedCodes(userId)])].slice(-200)
            : [];

        const { serverNow, items, totalNew, seenCodes } = await getRecentUnlockedAchievements({
            data: since
                ? { since, excludeCodes: excludeCodes.length > 0 ? excludeCodes : undefined }
                : {},
        });

        if (generation !== sessionGeneration || activeSessionUserId !== userId) return;

        writeLastSeenAt(userId, serverNow);
        if (!since || items.length === 0) return;

        const unseen = items.filter((item) => !toastedThisSession.has(item.codeName));
        if (unseen.length === 0) {
            enqueueAchievementToasts([], 0, userId, seenCodes);
            return;
        }

        const overflowCount = Math.max(0, totalNew - items.length);
        enqueueAchievementToasts(unseen, overflowCount, userId, seenCodes);
        invalidateAchievementQueries(queryClient);
    }
    catch {
        if (generation === sessionGeneration) {
            lastSyncAt = previousSyncAt;
        }
    }
    finally {
        if (syncInFlightGeneration === generation) {
            syncInFlightGeneration = null;
        }
    }
};


export const maybeTriggerNightOwl = (queryClient: QueryClient, userId?: number) => {
    if (!userId || typeof window === "undefined") return;
    const hour = new Date().getHours();

    if (hour >= 2 && hour < 5) {
        void triggerClientAchievement("secret_night_owl", queryClient, userId);
    }
};


export const triggerClientAchievement = async (codeName: ClientEventAchievementCode, queryClient?: QueryClient, userId?: number) => {
    if (!userId) return;
    ensureSessionUser(userId);
    const generation = sessionGeneration;

    const completed = readCompletedClientCodes(userId);
    if (completed.has(codeName)) return;

    const sessionKey = `${userId}:${codeName}`;
    if (inFlightRequests.has(sessionKey)) return;

    inFlightRequests.add(sessionKey);

    try {
        const { unlocked, recorded } = await postUnlockClientAchievement({ data: { codeName } });
        if (generation !== sessionGeneration || activeSessionUserId !== userId) return;

        if (recorded) {
            markCompletedClientCode(userId, codeName);
        }

        if (unlocked) {
            enqueueAchievementToasts([unlocked], 0, userId);
            if (queryClient) {
                invalidateAchievementQueries(queryClient);
            }
        }
    }
    catch {
        // Non-critical Easter egg unlock, allow retry later.
    }
    finally {
        inFlightRequests.delete(sessionKey);
    }
};
