import {cn} from "@/client/utils/classnames";
import {orpc} from "@/client/rpc/client";
import {Volume2, VolumeX, X} from "lucide-react";
import {useNavigate, useRouterState} from "@tanstack/react-router";
import {useQuery, useQueryClient} from "@tanstack/react-query";
import {Badge} from "@/client/components/ui/badge";
import {Button} from "@/client/components/ui/button";
import {formatPercent} from "@/shared/utils/formatting/number";
import {getAchievementRarityTier} from "@/shared/utils/achievements";
import {lazy, Suspense, useEffect, useRef, useState} from "react";
import type {UnlockedAchievementToast} from "@/shared/types/achievements.types";
import {
    playAchievementUnlockSound,
    resetAchievementSession,
    subscribeAchievementToasts,
    syncRecentAchievements,
    toggleAchievementSoundMuted,
    useAchievementSoundMuted,
    useKonamiCodeAchievement,
} from "@/client/utils/achievement-toasts";


const AchievementBadge = lazy(() =>
    import("@/client/components/achievements/AchievementBadge")
        .then((m) => ({ default: m.AchievementBadge })),
);


type QueuedToast = {
    key: string;
    item: UnlockedAchievementToast;
};

type ToastQueueState = {
    paused: boolean;
    queue: QueuedToast[];
    overflowCount: number;
};


const TOAST_DURATION_MS = 5500;
const INITIAL_TOAST_QUEUE: ToastQueueState = { queue: [], paused: false, overflowCount: 0 };


const shiftToast = (prev: ToastQueueState, unpause = false): ToastQueueState => {
    const queue = prev.queue.slice(1);
    return queue.length === 0 ? INITIAL_TOAST_QUEUE : { ...prev, queue, paused: unpause ? false : prev.paused };
};


export function AchievementToastHost() {
    const isAdminRoute = useRouterState({ select: (state) => state.location.pathname.startsWith("/admin") });
    const { data: currentUser } = useQuery(orpc.auth.getCurrentUser.queryOptions());
    const userId = isAdminRoute ? null : (currentUser?.id ?? null);

    useKonamiCodeAchievement(userId);

    if (isAdminRoute) return null;

    return (
        <AchievementToastQueue
            userId={userId}
            key={userId ?? "anon"}
            username={currentUser?.name ?? null}
        />
    );
}


function AchievementToastQueue({ userId, username }: { userId: number | null; username: string | null }) {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const soundMuted = useAchievementSoundMuted();

    const startedAtRef = useRef<number>(0);
    const lastKeyRef = useRef<string | null>(null);
    const remainingMsRef = useRef(TOAST_DURATION_MS);
    const [{ queue, paused, overflowCount }, setState] = useState(INITIAL_TOAST_QUEUE);

    const current = queue[0] ?? null;
    const currentKey = current?.key ?? null;
    const extraCount = Math.max(0, queue.length - 1) + overflowCount;

    const currentTier = current ? getAchievementRarityTier(current.item.rarity) : "common";
    const isSpecialSound = Boolean(current && (current.item.secret || currentTier === "rare" || currentTier === "ultra"));

    useEffect(() => {
        return subscribeAchievementToasts((items, extra) => {
            const nextEntries = items.map((item) => ({
                item,
                key: `${item.codeName}-${Date.now()}-${Math.random()}`,
            }));
            setState((prev) => ({
                ...prev,
                queue: [...prev.queue, ...nextEntries],
                overflowCount: extra > 0 ? prev.overflowCount + extra : prev.overflowCount,
            }));
        });
    }, []);

    useEffect(() => {
        if (!userId) {
            resetAchievementSession();
            return;
        }

        void syncRecentAchievements(userId, queryClient, true);

        const handleVisibility = () => {
            if (document.visibilityState === "visible") {
                void syncRecentAchievements(userId, queryClient);
            }
        };

        document.addEventListener("visibilitychange", handleVisibility);
        return () => document.removeEventListener("visibilitychange", handleVisibility);
    }, [userId, queryClient]);

    useEffect(() => {
        if (!currentKey) {
            lastKeyRef.current = null;
            return;
        }

        if (lastKeyRef.current !== currentKey) {
            lastKeyRef.current = currentKey;
            remainingMsRef.current = TOAST_DURATION_MS;
            playAchievementUnlockSound(isSpecialSound);
        }

        if (paused) return;

        startedAtRef.current = Date.now();
        const timer = setTimeout(() => {
            setState((prev) => shiftToast(prev));
        }, remainingMsRef.current);

        return () => {
            clearTimeout(timer);
            const elapsed = Date.now() - startedAtRef.current;
            remainingMsRef.current = Math.max(250, remainingMsRef.current - elapsed);
        };
    }, [currentKey, paused, isSpecialSound]);

    if (!current) return null;

    const { item } = current;
    const isRare = currentTier === "rare";
    const isUltra = currentTier === "ultra";
    const hasRarity = item.rarity !== null && item.rarity > 0;

    const eyebrow = item.secret
        ? `Secret unlocked${hasRarity ? ` · ${formatPercent(item.rarity)}` : ""}`
        : isUltra && hasRarity
            ? `Ultra rare · ${formatPercent(item.rarity)}`
            : isRare && hasRarity
                ? `Rare achievement · ${formatPercent(item.rarity)}`
                : "Achievement unlocked";

    const dismissCurrent = () => {
        setState((prev) => shiftToast(prev));
    };

    const handleOpen = () => {
        if (!username) return;
        setState((prev) => shiftToast(prev, true));

        void navigate({
            hash: `ach-${item.codeName}`,
            to: "/achievements/$username",
            search: { activeTab: item.category },
            params: { username },
        });
    };

    const toastBody = (
        <>
            <Suspense fallback={<div aria-hidden="true" className="size-12 shrink-0"/>}>
                <AchievementBadge
                    size="sm"
                    unlocked={true}
                    icon={item.icon}
                    shape={item.shape}
                    rarity={item.rarity}
                    pattern={item.pattern}
                    category={item.category}
                />
            </Suspense>

            <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                    <span className={cn("truncate text-[10px] font-bold uppercase tracking-[0.14em]",
                        isUltra
                            ? "text-platinum"
                            : isRare
                                ? "text-gold"
                                : item.secret
                                    ? "text-fuchsia-400"
                                    : "text-brand")}
                    >
                        {eyebrow}
                    </span>
                    {extraCount > 0 &&
                        <Badge variant="secondary" className="h-4 border-border px-1.5 text-[10px] font-semibold tabular-nums text-muted-foreground">
                            +{extraCount}
                        </Badge>
                    }
                </div>
                <div className="mt-0.5 truncate text-sm font-semibold text-foreground">
                    {item.name}
                </div>
                <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
                    {item.metadata?.label ? `${item.metadata.label} · ${item.description}` : item.description}
                </p>
            </div>
        </>
    );

    return (
        <div
            aria-live="polite"
            onPointerEnter={(ev) => {
                if (ev.pointerType !== "mouse") return;
                setState((prev) => ({ ...prev, paused: true }));
            }}
            onPointerLeave={(ev) => {
                if (ev.pointerType !== "mouse") return;
                setState((prev) => ({ ...prev, paused: false }));
            }}
            className="pointer-events-none fixed inset-x-4 top-18 z-50 mx-auto w-auto max-w-md"
        >
            <div
                key={current.key}
                role="status"
                className={cn("group/ach-toast pointer-events-auto relative flex items-center gap-3.5 overflow-hidden rounded-xl " +
                    "border bg-card/95 p-3.5 shadow-2xl backdrop-blur-md animate-in fade-in slide-in-from-top-3 duration-300",
                    isUltra && "achievement-shimmer-live achievement-shimmer-ultra border-platinum/65 shadow-[0_12px_32px_-12px_rgba(56,189,248,0.42)]",
                    isRare && "achievement-shimmer-live border-gold/60 shadow-[0_12px_32px_-12px_rgba(234,185,73,0.45)]",
                    !isRare && !isUltra && item.secret && "border-fuchsia-500/50 shadow-[0_12px_28px_-12px_rgba(232,121,197,0.35)]",
                    !isRare && !isUltra && !item.secret && "border-brand/45 shadow-[0_12px_28px_-12px_rgba(0,0,0,0.75)]",
                )}
            >
                {username ? (
                    <button
                        type="button"
                        onClick={handleOpen}
                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3.5 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        {toastBody}
                    </button>
                ) : (
                    <div className="flex min-w-0 flex-1 items-center gap-3.5 text-left">
                        {toastBody}
                    </div>
                )}

                <div className="flex shrink-0 flex-col items-center gap-1 self-start">
                    <Button
                        size="icon-xs"
                        variant="hover"
                        aria-label="Dismiss achievement notification"
                        className="text-muted-foreground"
                        onClick={dismissCurrent}
                    >
                        <X className="size-3.5"/>
                    </Button>
                    <Button
                        size="icon-xs"
                        variant="hover"
                        title={soundMuted ? "Unmute unlock sound" : "Mute unlock sound"}
                        aria-label={soundMuted ? "Unmute achievement unlock sound" : "Mute achievement unlock sound"}
                        className="text-muted-foreground/75"
                        onClick={() => toggleAchievementSoundMuted()}
                    >
                        {soundMuted ? <VolumeX className="size-3.5"/> : <Volume2 className="size-3.5"/>}
                    </Button>
                </div>

                <div
                    style={{
                        "--toast-duration": `${TOAST_DURATION_MS}ms`,
                        animationPlayState: paused ? "paused" : "running",
                    } as React.CSSProperties}
                    className={cn("animate-achievement-timer absolute inset-x-0 bottom-0 h-0.5",
                        isUltra ? "bg-platinum" : isRare ? "bg-gold" : item.secret ? "bg-fuchsia-500" : "bg-brand",
                    )}
                />
            </div>
        </div>
    );
}
