import {render} from "takumi-js";
import {MediaType} from "@/lib/utils/enums";
import {toItemKey} from "@/lib/utils/media/item-key";
import {extractYear} from "@/lib/utils/formatting/date";
import type {MediaOfYearItem} from "@/lib/types/media-of-year.types";
import {getMediaDefinition} from "@/lib/media-definitions/definition.registry";
import {bodyFont, displayFont, readMediaCoverBuffer, serifFont, yearRecapImageRenderer} from "@/lib/server/domain/year-recap/year-recap-image";


const WIDTH = 1080;
const INK = "#f4f1ea";
const LINE = "#2c2b26";
const GOLD = "#e0b956";
const PAPER = "#121210";
const MUTED = "#9a958b";
const BRAND = "#4dd49b";
const SURFACE = "#191815";


const CARD_MEDIA_COLORS: Record<MediaType, string> = {
    [MediaType.MOVIES]: "#e5c158",
    [MediaType.SERIES]: "#7cc2d1",
    [MediaType.ANIME]: "#e59877",
    [MediaType.GAMES]: "#58c47c",
    [MediaType.BOOKS]: "#b799db",
    [MediaType.MANGA]: "#e07b8a",
};


// Strict 2:3 poster frames matching MyLists' 300x450 covers so artwork never stretches or overflows
const LAYOUTS = {
    1: { height: 1080, cols: 1, posterW: 440, posterH: 660, gapX: 0, gapY: 0 },
    2: { height: 960, cols: 2, posterW: 364, posterH: 546, gapX: 48, gapY: 0 },
    3: { height: 860, cols: 3, posterW: 300, posterH: 450, gapX: 34, gapY: 0 },
    4: { height: 1350, cols: 2, posterW: 304, posterH: 456, gapX: 56, gapY: 26 },
    5: { height: 1350, cols: 3, posterW: 296, posterH: 444, gapX: 36, gapY: 24 },
    6: { height: 1350, cols: 3, posterW: 296, posterH: 444, gapX: 36, gapY: 24 },
} as const;


export const renderMediaOfYearImage = async ({ username, year, items }: {
    year: number;
    username: string;
    items: MediaOfYearItem[];
}) => {
    const covers = await Promise.all(items.map((item, idx) => {
        return readMediaCoverBuffer(item.mediaType, item.mediaCover, `moty-cover-${idx}`);
    }));

    const overall = items.find((item) => item.isOverall);
    const quotedItem = overall?.blurb ? overall : items.find((item) => item.blurb) ?? null;
    const loadedImages = covers.filter((cover): cover is { src: string; data: ArrayBuffer } => cover !== null);

    const layout = LAYOUTS[Math.min(6, Math.max(1, items.length)) as keyof typeof LAYOUTS];
    const rows: Array<Array<{ item: MediaOfYearItem; coverSrc: string | null }>> = [];

    for (let i = 0; i < items.length; i += layout.cols) {
        rows.push(items.slice(i, i + layout.cols).map((item, offset) => ({
            item,
            coverSrc: covers[i + offset]?.src ?? null,
        })));
    }

    const rendered = await render(
        <div
            className="relative flex size-full flex-col overflow-hidden"
            style={{
                color: INK,
                fontFamily: bodyFont,
                backgroundColor: PAPER,
                backgroundImage:
                    "radial-gradient(circle at 82% 8%, rgba(224, 185, 86, 0.14), transparent 44%), " +
                    "radial-gradient(circle at 12% 96%, rgba(77, 212, 155, 0.08), transparent 40%)",
            }}
        >
            {[110, 175, 240, 305, 370].map((radius) => (
                <div
                    key={radius}
                    className="absolute rounded-full"
                    style={{
                        border: "1px solid rgba(224, 185, 86, 0.09)",
                        width: radius * 2,
                        height: radius * 2,
                        right: 90 - radius,
                        top: 90 - radius,
                    }}
                />
            ))}

            <div
                className="relative flex h-18.5 shrink-0 items-center justify-between px-14"
                style={{ borderBottom: `1px solid ${LINE}`, backgroundColor: "rgba(18, 18, 16, 0.55)" }}
            >
                <div className="flex items-center gap-3">
                    <div className="size-3 rounded-full" style={{ backgroundColor: BRAND }}/>
                    <span className="text-[25px] font-bold tracking-[4px]">
                        MYLISTS
                    </span>
                </div>
                <span className="text-[22px] font-bold tracking-[1px]" style={{ color: "#c4beb2" }}>
                    @{username}
                </span>
            </div>

            <div className="relative flex shrink-0 items-baseline gap-3.5 px-14 pt-6 pb-3">
                <span
                    style={{ fontFamily: displayFont }}
                    className="text-[60px] font-black leading-none tracking-[-0.5px]"
                >
                    Media of The Year
                </span>
                <span
                    style={{ fontFamily: displayFont, color: GOLD }}
                    className="text-[60px] font-black leading-none tracking-[-1px]"
                >
                    {year}
                </span>
            </div>

            <div className="relative flex flex-1 flex-col items-center justify-center px-14" style={{ gap: layout.gapY }}>
                {rows.map((row, rowIndex) => (
                    <div key={rowIndex} className="flex items-start justify-center" style={{ gap: layout.gapX }}>
                        {row.map(({ item, coverSrc }) => {
                            const mediaColor = CARD_MEDIA_COLORS[item.mediaType];
                            const mediaLabel = getMediaDefinition(item.mediaType).terminology.entry.singular.toUpperCase();
                            const releaseYear = item.releaseDate ? extractYear(item.releaseDate) : null;

                            return (
                                <div
                                    key={toItemKey(item)}
                                    className="flex flex-col"
                                    style={{ width: layout.posterW }}
                                >
                                    <div
                                        className="relative overflow-hidden rounded-xl"
                                        style={{
                                            width: layout.posterW,
                                            height: layout.posterH,
                                            backgroundColor: SURFACE,
                                            border: item.isOverall ? `3px solid ${GOLD}` : `1px solid ${LINE}`,
                                            boxShadow: item.isOverall
                                                ? "0 16px 38px -8px rgba(224, 185, 86, 0.34)"
                                                : "0 12px 26px -10px rgba(0, 0, 0, 0.72)",
                                        }}
                                    >
                                        {coverSrc ?
                                            <img
                                                alt=""
                                                src={coverSrc}
                                                className="size-full object-cover"
                                            />
                                            :
                                            <div className="flex size-full items-center justify-center p-6 text-center">
                                                <span className="line-clamp-4 text-[28px] font-bold" style={{ fontFamily: serifFont, color: "#d4d4d4" }}>
                                                    {item.mediaName}
                                                </span>
                                            </div>
                                        }
                                        {item.isOverall &&
                                            <div
                                                className="absolute top-3 left-3 flex items-center gap-1.5 rounded-full px-3 py-1"
                                                style={{
                                                    color: GOLD,
                                                    border: `1.5px solid ${GOLD}`,
                                                    backgroundColor: "rgba(18, 16, 10, 0.88)",
                                                }}
                                            >
                                                <svg
                                                    width="16"
                                                    height="16"
                                                    fill="none"
                                                    stroke={GOLD}
                                                    strokeWidth="2.4"
                                                    viewBox="0 0 24 24"
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                >
                                                    <path d="M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z"/>
                                                    <path d="M5 21h14"/>
                                                </svg>
                                                <span className="text-[15px] font-bold tracking-[1.5px]">
                                                    MOTY
                                                </span>
                                            </div>
                                        }
                                    </div>

                                    <div className="mt-2.5 flex flex-col gap-0.5 px-0.5">
                                        <span className="line-clamp-1 text-[20px] font-bold leading-snug">
                                            {item.mediaName}
                                        </span>
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="flex items-center gap-1.5">
                                                <div className="size-2 rounded-full" style={{ backgroundColor: mediaColor }}/>
                                                <span className="text-[14px] font-bold tracking-[1.2px]" style={{ color: mediaColor }}>
                                                    {mediaLabel}
                                                </span>
                                            </div>
                                            {releaseYear &&
                                                <span className="text-[14px] font-semibold" style={{ color: MUTED }}>
                                                    {releaseYear}
                                                </span>
                                            }
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                ))}
            </div>

            <div
                className="relative mx-14 mt-auto flex h-18.5 shrink-0 items-center justify-between gap-6"
                style={{ borderTop: `1px solid ${LINE}` }}
            >
                <div className="flex min-w-0 flex-1 items-baseline gap-2.5">
                    {quotedItem ?
                        <>
                            <span className="min-w-0 line-clamp-1 text-[20px]" style={{ fontFamily: serifFont, color: "#dfd9ce" }}>
                                “{quotedItem.blurb}”
                            </span>
                            <span className="max-w-60 shrink-0 line-clamp-1 text-[16px] font-semibold" style={{ color: MUTED }}>
                                — {quotedItem.mediaName}
                            </span>
                        </>
                        :
                        <span className="text-[19px]" style={{ fontFamily: serifFont, color: MUTED }}>
                            Personal highlights of {year}
                        </span>
                    }
                </div>
                <span className="shrink-0 text-[20px] font-bold tracking-[2.5px]" style={{ color: INK }}>
                    MYLISTS.INFO
                </span>
            </div>
        </div>,
        {
            width: WIDTH,
            format: "png",
            emoji: "from-font",
            height: layout.height,
            images: loadedImages,
            renderer: await yearRecapImageRenderer,
            jsx: { tailwindClassesProperty: "className" },
        },
    );

    return {
        filename: `${username}-${year}-moty.png`,
        dataUrl: `data:image/png;base64,${Buffer.from(rendered).toString("base64")}`,
    };
};
