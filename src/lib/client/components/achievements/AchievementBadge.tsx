import {useId} from "react";
import {cn} from "@/lib/utils/classnames";
import {AchievementCategory} from "@/lib/utils/enums";
import {getAchievementRarityTier} from "@/lib/utils/achievements";
import {ACHIEVEMENT_CATEGORY_PALETTE, ACHIEVEMENT_ICON_MAP} from "@/lib/client/components/achievements/achievement-icons";
import type {AchievementBadgePattern, AchievementBadgeShape, AchievementIconKey} from "@/lib/types/achievements.types";


export type AchievementBadgeStyle = "medallion" | "flat";

// Flip between "flat" and "medallion" to switch the global badge style.
export const DEFAULT_ACHIEVEMENT_BADGE_STYLE: AchievementBadgeStyle = "flat";


interface AchievementBadgeProps {
    icon: AchievementIconKey;
    shape: AchievementBadgeShape;
    pattern: AchievementBadgePattern;
    category: AchievementCategory;
    rarity?: number | null;
    unlocked?: boolean;
    hidden?: boolean;
    size?: "xs" | "sm" | "md" | "lg";
    badgeStyle?: AchievementBadgeStyle;
    className?: string;
}


const SIZE_CLASSES = {
    xs: { box: "size-10", icon: "size-4.5", diamondIcon: "size-3.5" },
    sm: { box: "size-12", icon: "size-5.5", diamondIcon: "size-4.5" },
    md: { box: "size-14", icon: "size-6.5", diamondIcon: "size-5" },
    lg: { box: "size-18", icon: "size-8.5", diamondIcon: "size-6.5" },
} as const;


const RAYS = Array.from({ length: 12 }, (_, index) => {
    const angle = (Math.PI * 2 * index) / 12;
    return {
        x2: Number((40 + 38 * Math.cos(angle)).toFixed(1)),
        y2: Number((40 + 38 * Math.sin(angle)).toFixed(1)),
    };
});


const DOTS = [16, 28, 40, 52, 64].flatMap((x) =>
    [16, 28, 40, 52, 64].map((y) => ({ x, y }))
);


function polygonPoints(sides: number, radius: number, offsetAngle: number) {
    return Array.from({ length: sides }, (_, i) => {
        const angle = ((Math.PI * 2) / sides) * i + offsetAngle;
        return `${(40 + radius * Math.cos(angle)).toFixed(1)},${(40 + radius * Math.sin(angle)).toFixed(1)}`;
    }).join(" ");
}


function roundedPolygonPath(sides: number, radius: number, cornerRadius: number, offsetAngle: number) {
    const pts = Array.from({ length: sides }, (_, i) => {
        const angle = ((Math.PI * 2) / sides) * i + offsetAngle;
        return { x: 40 + radius * Math.cos(angle), y: 40 + radius * Math.sin(angle) };
    });

    const parts: string[] = [];
    for (let i = 0; i < sides; i++) {
        const prev = pts[(i - 1 + sides) % sides];
        const curr = pts[i];
        const next = pts[(i + 1) % sides];

        const v1x = prev.x - curr.x;
        const v1y = prev.y - curr.y;
        const len1 = Math.hypot(v1x, v1y);
        const v2x = next.x - curr.x;
        const v2y = next.y - curr.y;
        const len2 = Math.hypot(v2x, v2y);

        const d = Math.min(cornerRadius, len1 / 2, len2 / 2);
        const p1x = curr.x + (v1x / len1) * d;
        const p1y = curr.y + (v1y / len1) * d;
        const p2x = curr.x + (v2x / len2) * d;
        const p2y = curr.y + (v2y / len2) * d;

        parts.push(i === 0 ? `M ${p1x.toFixed(1)} ${p1y.toFixed(1)}` : `L ${p1x.toFixed(1)} ${p1y.toFixed(1)}`);
        parts.push(`Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)} ${p2x.toFixed(1)} ${p2y.toFixed(1)}`);
    }
    parts.push("Z");
    return parts.join(" ");
}


const HEX_POINTS = {
    outer: polygonPoints(6, 36, -Math.PI / 2),
    clip: polygonPoints(6, 32, -Math.PI / 2),
    inner: polygonPoints(6, 31.5, -Math.PI / 2),
};


const OCTAGON_POINTS = {
    outer: polygonPoints(8, 36, Math.PI / 8),
    clip: polygonPoints(8, 32, Math.PI / 8),
    inner: polygonPoints(8, 31.5, Math.PI / 8),
};


const SHIELD_PATHS = {
    outer: "M40 5 L69 15 V40 C69 57 56 69 40 75 C24 69 11 57 11 40 V15 Z",
    inner: "M40 10.5 L63.5 18.8 V39.5 C63.5 53.5 52.8 63.6 40 68.8 C27.2 63.6 16.5 53.5 16.5 39.5 V18.8 Z",
};


const FLAT_SHAPES = {
    hex: {
        outer: roundedPolygonPath(6, 35.5, 6.5, -Math.PI / 2),
        clip: roundedPolygonPath(6, 33.5, 5.5, -Math.PI / 2),
        inner: roundedPolygonPath(6, 30.5, 4.5, -Math.PI / 2),
    },
    octagon: {
        outer: roundedPolygonPath(8, 35.5, 5.5, Math.PI / 8),
        clip: roundedPolygonPath(8, 33.5, 4.5, Math.PI / 8),
        inner: roundedPolygonPath(8, 30.5, 3.8, Math.PI / 8),
    },
    diamond: {
        outer: roundedPolygonPath(4, 36, 7.5, -Math.PI / 2),
        clip: roundedPolygonPath(4, 33.8, 6.5, -Math.PI / 2),
        inner: roundedPolygonPath(4, 30.5, 5.5, -Math.PI / 2),
    },
    shield: {
        outer: "M40 6.5 C51.5 6.5 61.5 10 66.5 13.2 C68 14.1 68.8 15.6 68.8 17.4 V39.2 C68.8 55 56.5 66.6 41.6 72.4 C40.6 72.8 39.4 72.8 38.4 72.4 C23.5 66.6 11.2 55 11.2 39.2 V17.4 C11.2 15.6 12 14.1 13.5 13.2 C18.5 10 28.5 6.5 40 6.5 Z",
        clip: "M40 8.5 C50.8 8.5 60 11.7 64.8 14.7 C66.1 15.5 66.8 16.8 66.8 18.4 V39 C66.8 53.7 55.4 64.6 41.4 70.1 C40.5 70.4 39.5 70.4 38.6 70.1 C24.6 64.6 13.2 53.7 13.2 39 V18.4 C13.2 16.8 13.9 15.5 15.2 14.7 C20 11.7 29.2 8.5 40 8.5 Z",
        inner: "M40 11.2 C49.8 11.2 58.2 14.1 62.6 16.8 C63.7 17.5 64.2 18.6 64.2 20 V38.8 C64.2 52 54 62 41.2 67 C40.4 67.3 39.6 67.3 38.8 67 C26 62 15.8 52 15.8 38.8 V20 C15.8 18.6 16.3 17.5 17.4 16.8 C21.8 14.1 30.2 11.2 40 11.2 Z",
    },
} as const;


function MedallionFramePath({ shape, variant = "outer" }: { shape: AchievementBadgeShape; variant?: "outer" | "clip" | "inner" }) {
    if (shape === "circle") {
        const r = variant === "outer" ? 35 : variant === "clip" ? 31 : 30.5;
        return <circle cx="40" cy="40" r={r}/>;
    }
    if (shape === "hex") {
        return <polygon points={HEX_POINTS[variant]} strokeLinejoin="round"/>;
    }
    if (shape === "octagon") {
        return <polygon points={OCTAGON_POINTS[variant]} strokeLinejoin="round"/>;
    }
    if (shape === "shield") {
        return <path d={variant === "outer" ? SHIELD_PATHS.outer : SHIELD_PATHS.inner} strokeLinejoin="round"/>;
    }
    const o = variant === "outer" ? 4 : variant === "clip" ? 8 : 8.5;
    return <polygon points={`40,${o} ${80 - o},40 40,${80 - o} ${o},40`} strokeLinejoin="round"/>;
}


function FlatFramePath({ shape, variant = "outer" }: { shape: AchievementBadgeShape; variant?: "outer" | "clip" | "inner" }) {
    if (shape === "circle") {
        const r = variant === "outer" ? 34.5 : variant === "clip" ? 32.5 : 29.5;
        return <circle cx="40" cy="40" r={r}/>;
    }
    return <path d={FLAT_SHAPES[shape][variant]}/>;
}


export function AchievementBadge({
    badgeStyle = DEFAULT_ACHIEVEMENT_BADGE_STYLE,
    ...props
}: AchievementBadgeProps) {
    if (badgeStyle === "medallion") {
        return <MedallionBadge {...props}/>;
    }
    return <FlatBadge {...props}/>;
}


function FlatBadge({
    icon,
    shape,
    pattern,
    category,
    rarity = null,
    unlocked = true,
    hidden = false,
    size = "md",
    className,
}: Omit<AchievementBadgeProps, "badgeStyle">) {
    const uid = useId().replace(/:/g, "");
    const palette = ACHIEVEMENT_CATEGORY_PALETTE[category];
    const tier = unlocked ? getAchievementRarityTier(rarity) : "common";
    const isRare = unlocked && tier === "rare";
    const isUltra = unlocked && tier === "ultra";

    const IconComponent = ACHIEVEMENT_ICON_MAP[hidden ? "question" : icon];
    const sizeSpec = SIZE_CLASSES[size];

    const strokeColor = !unlocked ? "var(--border)" : palette.accent;
    const patternColor = isUltra ? "#7dd3fc" : isRare ? "#fde68a" : "#ffffff";
    const isShiny = isRare || isUltra;

    const iconColor = !unlocked
        ? "var(--muted-foreground)"
        : isUltra
            ? "#e0f2fe"
            : isRare
                ? "#fff6d6"
                : palette.accent;

    return (
        <div
            className={cn(
                "relative inline-grid shrink-0 place-items-center select-none",
                !unlocked && "opacity-60",
                sizeSpec.box,
                className,
            )}
        >
            <svg
                viewBox="0 0 80 80"
                aria-hidden="true"
                className={cn(
                    "size-full overflow-visible",
                    isUltra && "drop-shadow-[0_0_7px_rgba(56,189,248,0.52)]",
                    isRare && "drop-shadow-[0_0_6px_rgba(234,185,73,0.42)]",
                )}
            >
                <defs>
                    <clipPath id={`flat-clip-${uid}`}>
                        <FlatFramePath shape={shape} variant="clip"/>
                    </clipPath>

                    {isUltra && (
                        <>
                            <linearGradient id={`flat-rim-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
                                <stop offset="0%" stopColor="#e0f2fe"/>
                                <stop offset="30%" stopColor="#7dd3fc"/>
                                <stop offset="68%" stopColor="#38bdf8"/>
                                <stop offset="100%" stopColor="#0284c7"/>
                            </linearGradient>
                            <linearGradient id={`flat-sheen-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
                                <stop offset="0%" stopColor="#bae6fd" stopOpacity="0.34"/>
                                <stop offset="46%" stopColor="#38bdf8" stopOpacity="0.16"/>
                                <stop offset="100%" stopColor="#081424" stopOpacity="0.30"/>
                            </linearGradient>
                        </>
                    )}

                    {isRare && (
                        <>
                            <linearGradient id={`flat-rim-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
                                <stop offset="0%" stopColor="#fff4b8"/>
                                <stop offset="48%" stopColor="#eab949"/>
                                <stop offset="100%" stopColor="#a86f16"/>
                            </linearGradient>
                            <linearGradient id={`flat-sheen-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
                                <stop offset="0%" stopColor="#fff3b0" stopOpacity="0.26"/>
                                <stop offset="48%" stopColor="#eab949" stopOpacity="0.14"/>
                                <stop offset="100%" stopColor="#140f06" stopOpacity="0.24"/>
                            </linearGradient>
                        </>
                    )}
                </defs>

                {/* Base flat surface (clean charcoal for common, deep tinted for rare/ultra) */}
                <g
                    fill={!unlocked ? "var(--muted)" : isUltra ? "#0d1829" : isRare ? "#1a160f" : "#1d1e22"}
                    fillOpacity={!unlocked ? 0.35 : 1}
                >
                    <FlatFramePath shape={shape} variant="outer"/>
                </g>

                {/* Minimal architectural pattern (+ tinted sheen for rare/ultra) */}
                {unlocked && (
                    <g clipPath={`url(#flat-clip-${uid})`}>
                        {isShiny && (
                            <>
                                <rect
                                    x="0"
                                    y="0"
                                    width="80"
                                    height="80"
                                    fill={isUltra ? "#38bdf8" : "#eab949"}
                                    fillOpacity={isUltra ? 0.16 : 0.15}
                                />
                                <rect x="0" y="0" width="80" height="80" fill={`url(#flat-sheen-${uid})`}/>
                                <polygon
                                    points="-8,46 46,-8 62,-8 -8,62"
                                    fill={isUltra ? "#bae6fd" : "#ffffff"}
                                    fillOpacity={isUltra ? 0.16 : 0.11}
                                />
                            </>
                        )}
                        {pattern === "rings" && (
                            <>
                                <circle cx="40" cy="40" r="18" fill="none" stroke={patternColor} strokeOpacity={isShiny ? "0.16" : "0.055"} strokeWidth="1"/>
                                <circle cx="40" cy="40" r="26" fill="none" stroke={patternColor} strokeOpacity={isShiny ? "0.11" : "0.04"} strokeWidth="1"/>
                            </>
                        )}
                        {pattern === "rays" && RAYS.map((ray, index) => (
                            <line
                                key={index}
                                x1="40"
                                y1="40"
                                x2={ray.x2}
                                y2={ray.y2}
                                stroke={patternColor}
                                strokeOpacity={isShiny ? "0.15" : "0.055"}
                                strokeWidth={isShiny ? "1.5" : "1.25"}
                            />
                        ))}
                        {pattern === "dots" && DOTS.map((dot, index) => (
                            <circle
                                key={index}
                                cx={dot.x}
                                cy={dot.y}
                                r={isShiny ? "1.15" : "1.05"}
                                fill={patternColor}
                                fillOpacity={isShiny ? "0.2" : "0.075"}
                            />
                        ))}
                    </g>
                )}

                {/* Flat outer stroke (dashed when locked, colored ring for common, metallic gradient on rare/ultra) */}
                <g
                    fill="none"
                    stroke={isShiny ? `url(#flat-rim-${uid})` : strokeColor}
                    strokeOpacity={!unlocked ? 0.9 : isShiny ? 1 : 0.65}
                    strokeWidth={!unlocked ? 1.6 : isShiny ? 2.4 : 1.75}
                    strokeDasharray={!unlocked ? "4.5 3.5" : undefined}
                    strokeLinecap="round"
                >
                    <FlatFramePath shape={shape} variant="outer"/>
                </g>

                {/* Crisp inner hairline on rare / ultra badges */}
                {isShiny && (
                    <g
                        fill="none"
                        stroke={isUltra ? "#bae6fd" : "#fff3b0"}
                        strokeOpacity={isUltra ? 0.42 : 0.34}
                        strokeWidth="1"
                    >
                        <FlatFramePath shape={shape} variant="inner"/>
                    </g>
                )}

                {/* Minimal top rarity pip */}
                {isUltra && (() => {
                    const y = shape === "diamond" ? 16.5 : 14.5;
                    return (
                        <polygon
                            points={`40,${y - 2.6} ${40 + 2.6},${y} 40,${y + 2.6} ${40 - 2.6},${y}`}
                            fill="#bae6fd"
                            stroke="#e0f2fe"
                            strokeWidth="0.4"
                        />
                    );
                })()}
                {isRare && (
                    <circle cx="40" cy={shape === "diamond" ? 16.5 : 14.5} r="1.9" fill="#fff4b8"/>
                )}
            </svg>

            <span
                aria-hidden="true"
                className={cn(
                    "pointer-events-none absolute inset-0 grid place-items-center",
                    shape === "shield" && "-translate-y-0.5",
                    isShiny && "drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]",
                )}
                style={{ color: iconColor }}
            >
                <IconComponent className={shape === "diamond" ? sizeSpec.diamondIcon : sizeSpec.icon}/>
            </span>
        </div>
    );
}


function MedallionBadge({
    icon,
    shape,
    pattern,
    category,
    rarity = null,
    unlocked = true,
    hidden = false,
    size = "md",
    className,
}: Omit<AchievementBadgeProps, "badgeStyle">) {
    const uid = useId().replace(/:/g, "");
    const palette = ACHIEVEMENT_CATEGORY_PALETTE[category];
    const tier = unlocked ? getAchievementRarityTier(rarity) : "common";
    const isRare = unlocked && tier === "rare";
    const isUltra = unlocked && tier === "ultra";

    const IconComponent = ACHIEVEMENT_ICON_MAP[hidden ? "question" : icon];
    const sizeSpec = SIZE_CLASSES[size];

    const iconColor = !unlocked
        ? "var(--muted-foreground)"
        : isUltra
            ? "#f0f9ff"
            : isRare
                ? "#fff6d6"
                : palette.accent;

    return (
        <div
            className={cn(
                "relative inline-grid shrink-0 place-items-center select-none",
                !unlocked && "opacity-60",
                sizeSpec.box,
                className,
            )}
        >
            <svg
                viewBox="0 0 80 80"
                aria-hidden="true"
                className={cn(
                    "size-full overflow-visible",
                    isUltra && "drop-shadow-[0_0_6px_rgba(186,230,253,0.45)]",
                    isRare && "drop-shadow-[0_0_5px_rgba(234,185,73,0.38)]",
                )}
            >
                <defs>
                    {isUltra ? (
                        <linearGradient id={`rim-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
                            <stop offset="0%" stopColor="#ffffff"/>
                            <stop offset="30%" stopColor="#bae6fd"/>
                            <stop offset="68%" stopColor="#c7d2fe"/>
                            <stop offset="100%" stopColor="#7dd3fc"/>
                        </linearGradient>
                    ) : isRare ? (
                        <linearGradient id={`rim-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
                            <stop offset="0%" stopColor="#fff0a8"/>
                            <stop offset="45%" stopColor="#eab949"/>
                            <stop offset="100%" stopColor="#946519"/>
                        </linearGradient>
                    ) : !unlocked ? (
                        <linearGradient id={`rim-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
                            <stop offset="0%" style={{ stopColor: "var(--muted-foreground)" }} stopOpacity="0.45"/>
                            <stop offset="100%" style={{ stopColor: "var(--border)" }}/>
                        </linearGradient>
                    ) : (
                        <linearGradient id={`rim-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
                            <stop offset="0%" stopColor={palette.accent} stopOpacity="0.92"/>
                            <stop offset="100%" stopColor={palette.deep}/>
                        </linearGradient>
                    )}

                    {!unlocked ? (
                        <radialGradient id={`bg-${uid}`} cx="50%" cy="40%" r="70%">
                            <stop offset="0%" style={{ stopColor: "var(--card)" }}/>
                            <stop offset="100%" style={{ stopColor: "var(--muted)" }}/>
                        </radialGradient>
                    ) : isUltra ? (
                        <radialGradient id={`bg-${uid}`} cx="32%" cy="20%" r="80%">
                            <stop offset="0%" stopColor="#e0f2fe" stopOpacity="0.34"/>
                            <stop offset="48%" stopColor={palette.deep} stopOpacity="0.94"/>
                            <stop offset="100%" stopColor="#090d16"/>
                        </radialGradient>
                    ) : (
                        <radialGradient id={`bg-${uid}`} cx="35%" cy="22%" r="78%">
                            <stop offset="0%" stopColor={palette.accent} stopOpacity="0.38"/>
                            <stop offset="56%" stopColor={palette.deep} stopOpacity="0.92"/>
                            <stop offset="100%" stopColor="#0d0e11"/>
                        </radialGradient>
                    )}

                    <clipPath id={`clip-${uid}`}>
                        <MedallionFramePath shape={shape} variant="clip"/>
                    </clipPath>
                </defs>

                <g
                    fill={`url(#bg-${uid})`}
                    stroke={`url(#rim-${uid})`}
                    strokeWidth={isRare || isUltra ? 3.2 : unlocked ? 2.5 : 1.8}
                >
                    <MedallionFramePath shape={shape} variant="outer"/>
                </g>

                {unlocked && (
                    <g clipPath={`url(#clip-${uid})`}>
                        {pattern === "rings" && (
                            <>
                                <circle cx="40" cy="40" r="16" fill="none" stroke={isUltra ? "#bae6fd" : palette.accent} strokeOpacity="0.18" strokeWidth="1"/>
                                <circle cx="40" cy="40" r="24" fill="none" stroke={isUltra ? "#bae6fd" : palette.accent} strokeOpacity="0.12" strokeWidth="1"/>
                            </>
                        )}
                        {pattern === "rays" && RAYS.map((ray, index) => (
                            <line
                                key={index}
                                x1="40"
                                y1="40"
                                x2={ray.x2}
                                y2={ray.y2}
                                stroke={isUltra ? "#bae6fd" : palette.accent}
                                strokeOpacity={isUltra ? "0.18" : "0.14"}
                                strokeWidth="2"
                            />
                        ))}
                        {pattern === "dots" && DOTS.map((dot, index) => (
                            <circle
                                key={index}
                                cx={dot.x}
                                cy={dot.y}
                                r="1.2"
                                fill={isUltra ? "#bae6fd" : palette.accent}
                                fillOpacity="0.2"
                            />
                        ))}
                        <ellipse cx="40" cy="14" rx="26" ry="12" fill="#ffffff" opacity={isUltra ? "0.18" : "0.11"}/>
                    </g>
                )}

                {unlocked && (
                    <g fill="none" stroke={isUltra ? "#e0f2fe" : "#ffffff"} strokeOpacity={isUltra ? 0.34 : isRare ? 0.24 : 0.14} strokeWidth="1">
                        <MedallionFramePath shape={shape} variant="inner"/>
                    </g>
                )}

                {isUltra && (
                    <polygon points="40,7.5 43.8,12 40,16.5 36.2,12" fill="#e0f2fe" stroke="#ffffff" strokeWidth="0.6" opacity="0.96"/>
                )}
                {isRare && (
                    <circle cx="40" cy="11" r="2" fill="#fff2b2" opacity="0.95"/>
                )}
            </svg>

            <span
                aria-hidden="true"
                className={cn(
                    "pointer-events-none absolute inset-0 grid place-items-center",
                    shape === "shield" && "-translate-y-0.5",
                    unlocked && "drop-shadow-[0_2px_3px_rgba(0,0,0,0.72)]",
                )}
                style={{ color: iconColor }}
            >
                <IconComponent className={shape === "diamond" ? sizeSpec.diamondIcon : sizeSpec.icon}/>
            </span>
        </div>
    );
}
