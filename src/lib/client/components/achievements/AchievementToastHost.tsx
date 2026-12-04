import {cn} from "@/lib/utils/classnames";
import {Volume2, VolumeX, X} from "lucide-react";
import {useNavigate} from "@tanstack/react-router";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {useQueryClient} from "@tanstack/react-query";
import {Badge} from "@/lib/client/components/ui/badge";
import {Button} from "@/lib/client/components/ui/button";
import {formatPercent} from "@/lib/utils/formatting/number";
import {getAchievementRarityTier} from "@/lib/utils/achievements";
import {lazy, Suspense, useEffect, useRef, useState} from "react";
import type {UnlockedAchievementToast} from "@/lib/types/achievements.types";
import {
    playAchievementUnlockSound,
    resetAchievementSession,
    subscribeAchievementToasts,
    syncRecentAchievements,
    toggleAchievementSoundMuted,
    useAchievementSoundMuted,
    useKonamiCodeAchievement,
} from "@/lib/client/achievements/achievement-toasts";


const AchievementBadge = lazy(() =>
    import("@/lib/client/components/achievements/AchievementBadge")
        .then((m) => ({ default: m.AchievementBadge })),
);


type QueuedToast = {
    key: string;
    item: UnlockedAchievementToast;
};


const TOAST_DURATION_MS = 5500;


export function AchievementToastHost() {
    useKonamiCodeAchievement();
    const navigate = useNavigate();
    const { currentUser } = useAuth();
    const queryClient = useQueryClient();
    const isHoveredRef = useRef(false);
    const soundMuted = useAchievementSoundMuted();

    const startedAtRef = useRef<number>(0);
    const remainingMsRef = useRef(TOAST_DURATION_MS);
    const [paused, setPaused] = useState(false);
    const [queue, setQueue] = useState<QueuedToast[]>([]);

    const lastKeyRef = useRef<string | null>(null);
    const [overflowCount, setOverflowCount] = useState(0);
    const prevUserIdRef = useRef<number | null>(currentUser?.id ?? null);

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
            setQueue((prev) => [...prev, ...nextEntries]);
            if (extra > 0) {
                setOverflowCount((prev) => prev + extra);
            }
        });
    }, []);

    useEffect(() => {
        const userId = currentUser?.id ?? null;
        if (prevUserIdRef.current !== userId) {
            prevUserIdRef.current = userId;
            setQueue([]);
            setOverflowCount(0);
            resetAchievementSession();
        }

        if (!userId) return;

        void syncRecentAchievements(userId, queryClient, true);

        const handleVisibility = () => {
            if (document.visibilityState === "visible") {
                void syncRecentAchievements(userId, queryClient);
            }
        };

        document.addEventListener("visibilitychange", handleVisibility);
        return () => document.removeEventListener("visibilitychange", handleVisibility);
    }, [currentUser?.id, queryClient]);

    useEffect(() => {
        if (!currentKey) {
            lastKeyRef.current = null;
            isHoveredRef.current = false;
            setPaused(false);
            setOverflowCount(0);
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
            setQueue((prev) => prev.slice(1));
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
        setPaused(isHoveredRef.current);
        setQueue((prev) => prev.slice(1));
    };

    const handleOpen = () => {
        if (!currentUser) return;
        isHoveredRef.current = false;
        setPaused(false);
        setQueue((prev) => prev.slice(1));

        void navigate({
            hash: `ach-${item.codeName}`,
            to: "/achievements/$username",
            search: { activeTab: item.category },
            params: { username: currentUser.name },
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
                isHoveredRef.current = true;
                setPaused(true);
            }}
            onPointerLeave={(ev) => {
                if (ev.pointerType !== "mouse") return;
                isHoveredRef.current = false;
                setPaused(false);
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
                {currentUser ? (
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
