import {useId} from "react";
import {cn} from "@/client/utils/classnames";
import {AchievementCategory} from "@/shared/utils/enums";
import {getAchievementRarityTier} from "@/shared/utils/achievements";
import {AchievementBadgePattern, AchievementBadgeShape, AchievementIconKey} from "@/shared/types/achievements.types";
import {ACHIEVEMENT_CATEGORY_COLORS, ACHIEVEMENT_ICON_MAP} from "@/client/components/achievements/achievement-icons";


interface AchievementBadgeProps {
    hidden?: boolean;
    unlocked?: boolean;
    className?: string;
    rarity?: number | null;
    icon: AchievementIconKey;
    shape: AchievementBadgeShape;
    category: AchievementCategory;
    size?: "xs" | "sm" | "md" | "lg";
    pattern: AchievementBadgePattern;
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


const roundedPolygonPath = (sides: number, radius: number, cornerRadius: number, offsetAngle: number) => {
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
};


const BADGE_SHAPES = {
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


const BadgeFramePath = ({ shape, variant = "outer" }: { shape: AchievementBadgeShape; variant?: "outer" | "clip" | "inner" }) => {
    if (shape === "circle") {
        const r = variant === "outer" ? 34.5 : variant === "clip" ? 32.5 : 29.5;
        return <circle cx="40" cy="40" r={r}/>;
    }
    return <path d={BADGE_SHAPES[shape][variant]}/>;
};


export function AchievementBadge(props: AchievementBadgeProps) {
    const { icon, shape, pattern, category, rarity = null, unlocked = true, hidden = false, size = "md", className } = props;

    const accentColor = ACHIEVEMENT_CATEGORY_COLORS[category];
    const uid = useId().replace(/:/g, "");
    const tier = unlocked ? getAchievementRarityTier(rarity) : "common";

    const isRare = unlocked && tier === "rare";
    const isUltra = unlocked && tier === "ultra";

    const isShiny = isRare || isUltra;
    const sizeSpec = SIZE_CLASSES[size];
    const IconComponent = ACHIEVEMENT_ICON_MAP[hidden ? "question" : icon];

    const strokeColor = !unlocked ? "var(--border)" : accentColor;
    const patternColor = isUltra ? "#7dd3fc" : isRare ? "#fde68a" : "#ffffff";

    const pipY = shape === "diamond" ? 16.5 : 14.5;
    const iconColor = !unlocked
        ? "var(--muted-foreground)" : isUltra
            ? "#e0f2fe" : isRare
                ? "#fff6d6" : accentColor;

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
                aria-hidden="true"
                viewBox="0 0 80 80"
                className={cn(
                    "size-full overflow-visible",
                    isUltra && "drop-shadow-[0_0_7px_rgba(56,189,248,0.52)]",
                    isRare && "drop-shadow-[0_0_6px_rgba(234,185,73,0.42)]",
                )}
            >
                <defs>
                    <clipPath id={`badge-clip-${uid}`}>
                        <BadgeFramePath
                            shape={shape}
                            variant="clip"
                        />
                    </clipPath>

                    {isUltra &&
                        <>
                            <linearGradient id={`badge-rim-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
                                <stop offset="0%" stopColor="#e0f2fe"/>
                                <stop offset="30%" stopColor="#7dd3fc"/>
                                <stop offset="68%" stopColor="#38bdf8"/>
                                <stop offset="100%" stopColor="#0284c7"/>
                            </linearGradient>
                            <linearGradient id={`badge-sheen-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
                                <stop offset="0%" stopColor="#bae6fd" stopOpacity="0.34"/>
                                <stop offset="46%" stopColor="#38bdf8" stopOpacity="0.16"/>
                                <stop offset="100%" stopColor="#081424" stopOpacity="0.30"/>
                            </linearGradient>
                        </>
                    }

                    {isRare &&
                        <>
                            <linearGradient id={`badge-rim-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
                                <stop offset="0%" stopColor="#fff4b8"/>
                                <stop offset="48%" stopColor="#eab949"/>
                                <stop offset="100%" stopColor="#a86f16"/>
                            </linearGradient>
                            <linearGradient id={`badge-sheen-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
                                <stop offset="0%" stopColor="#fff3b0" stopOpacity="0.26"/>
                                <stop offset="48%" stopColor="#eab949" stopOpacity="0.14"/>
                                <stop offset="100%" stopColor="#140f06" stopOpacity="0.24"/>
                            </linearGradient>
                        </>
                    }
                </defs>

                <g
                    fillOpacity={!unlocked ? 0.35 : 1}
                    fill={!unlocked ? "var(--muted)" : isUltra ? "#0d1829" : isRare ? "#1a160f" : "#1d1e22"}
                >
                    <BadgeFramePath
                        shape={shape}
                        variant="outer"
                    />
                </g>

                {unlocked &&
                    <g clipPath={`url(#badge-clip-${uid})`}>
                        {isShiny &&
                            <>
                                <rect
                                    x="0" y="0" width="80" height="80"
                                    fillOpacity={isUltra ? 0.16 : 0.15}
                                    fill={isUltra ? "#38bdf8" : "#eab949"}
                                />
                                <rect x="0" y="0" width="80" height="80" fill={`url(#badge-sheen-${uid})`}/>
                                <polygon
                                    points="-8,46 46,-8 62,-8 -8,62"
                                    fillOpacity={isUltra ? 0.16 : 0.11}
                                    fill={isUltra ? "#bae6fd" : "#ffffff"}
                                />
                            </>
                        }
                        {pattern === "rings" &&
                            <>
                                <circle
                                    strokeWidth="1"
                                    stroke={patternColor}
                                    cx="40" cy="40" r="18" fill="none"
                                    strokeOpacity={isShiny ? "0.16" : "0.055"}
                                />
                                <circle
                                    strokeWidth="1"
                                    stroke={patternColor}
                                    cx="40" cy="40" r="26" fill="none"
                                    strokeOpacity={isShiny ? "0.11" : "0.04"}
                                />
                            </>
                        }
                        {pattern === "rays" && RAYS.map((ray, index) =>
                            <line
                                key={index}
                                x1="40" y1="40"
                                stroke={patternColor}
                                x2={ray.x2} y2={ray.y2}
                                strokeWidth={isShiny ? "1.5" : "1.25"}
                                strokeOpacity={isShiny ? "0.15" : "0.055"}
                            />
                        )}
                        {pattern === "dots" && DOTS.map((dot, index) =>
                            <circle
                                key={index}
                                fill={patternColor}
                                cx={dot.x} cy={dot.y}
                                r={isShiny ? "1.15" : "1.05"}
                                fillOpacity={isShiny ? "0.2" : "0.075"}
                            />
                        )}
                    </g>
                }

                <g
                    fill="none"
                    strokeLinecap="round"
                    strokeDasharray={!unlocked ? "4.5 3.5" : undefined}
                    strokeOpacity={!unlocked ? 0.9 : isShiny ? 1 : 0.65}
                    strokeWidth={!unlocked ? 1.6 : isShiny ? 2.4 : 1.75}
                    stroke={isShiny ? `url(#badge-rim-${uid})` : strokeColor}
                >
                    <BadgeFramePath
                        shape={shape}
                        variant="outer"
                    />
                </g>

                {isShiny &&
                    <g
                        fill="none"
                        strokeWidth="1"
                        strokeOpacity={isUltra ? 0.42 : 0.34}
                        stroke={isUltra ? "#bae6fd" : "#fff3b0"}
                    >
                        <BadgeFramePath
                            shape={shape}
                            variant="inner"
                        />
                    </g>
                }

                {isUltra &&
                    <polygon
                        fill="#bae6fd"
                        stroke="#e0f2fe" strokeWidth="0.4"
                        points={`40,${pipY - 2.6} ${40 + 2.6},${pipY} 40,${pipY + 2.6} ${40 - 2.6},${pipY}`}
                    />
                }
                {isRare && <circle cx="40" cy={pipY} r="1.9" fill="#fff4b8"/>}
            </svg>

            <span
                aria-hidden="true"
                style={{ color: iconColor }}
                className={cn(
                    "pointer-events-none absolute inset-0 grid place-items-center",
                    shape === "shield" && "-translate-y-0.5",
                    isShiny && "drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]",
                )}
            >
                <IconComponent
                    className={shape === "diamond" ? sizeSpec.diamondIcon : sizeSpec.icon}
                />
            </span>
        </div>
    );
}
