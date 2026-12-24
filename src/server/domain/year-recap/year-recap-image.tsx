import path from "node:path";
import {serverEnv} from "@/server/env";
import {Renderer} from "takumi-js/node";
import {createRequire} from "node:module";
import {MediaType} from "@/shared/utils/enums";
import {type FontDetails, render} from "takumi-js";
import {capitalize} from "@/shared/utils/formatting/text";
import {getImageFilename} from "@/server/core/images/image-url";
import {fetchSafeImageBuffer} from "@/server/core/images/image-saver";
import {type YearRecap, type YearRecapTitle} from "@/shared/types/year-recap.types";
import {formatContinuousTime, formatHours, formatNumber, formatPercent, zeroPad} from "@/shared/utils/formatting/number";


export const bodyFont = "Open Sans, Noto Sans JP, Noto Emoji";
export const serifFont = `"Source Serif 4", ${bodyFont}`;
export const displayFont = `Fira Sans Condensed, ${bodyFont}`;


const WIDTH = 1080;
const HEIGHT = 1350;
const fontWeights = [400, 700] as const;
const eyebrow = "text-[23px] font-bold tracking-[2px]";
const resolveDependency = createRequire(import.meta.url).resolve;


const palettes = {
    all: { paper: "#eae9d8", ink: "#142c29", line: "#bec7b5", accent: "#a6f1bf" },
    games: { paper: "#16291e", ink: "#eff4d9", line: "#51604f", accent: "#c9f667" },
    movies: { paper: "#f1e5ce", ink: "#37241c", line: "#bcb19e", accent: "#f2bd69" },
    series: { paper: "#dee9e7", ink: "#203542", line: "#a1b8bb", accent: "#93d8e3" },
    anime: { paper: "#38201f", ink: "#fff0dc", line: "#79514b", accent: "#ffab91" },
    books: { paper: "#30233c", ink: "#f5e9f8", line: "#735f7b", accent: "#e2bdf4" },
    manga: { paper: "#43263b", ink: "#ffedf1", line: "#885f75", accent: "#ffb2d3" },
} as const;


const mediaColors = {
    games: "#255f4f", series: "#84bcc7", movies: "#e7b858",
    anime: "#e99885", books: "#b3a5d7", manga: "#d678a4",
} as const;


const fontSubsets = [
    "latin", "latin-ext", "cyrillic", "cyrillic-ext", "greek",
    "greek-ext", "hebrew", "vietnamese", "symbols", "math",
] as const;


const resolveFontFile = (file: string) => {
    if (import.meta.url.startsWith("file:///$bunfs/")) {
        return path.join(path.dirname(process.execPath), "fonts", file);
    }

    return resolveDependency(file);
};


const fontSources: (Omit<FontDetails, "data"> & { file: string })[] = [
    {
        weight: 400,
        name: "Source Serif 4",
        file: "@fontsource/source-serif-4/files/source-serif-4-latin-400-normal.woff",
    },
    {
        weight: 900,
        name: "Fira Sans Condensed",
        file: "@fontsource/fira-sans-condensed/files/fira-sans-condensed-latin-900-normal.woff",
    },
    ...fontSubsets.flatMap((subset, subsetRank) => fontWeights.map(weight => ({
        weight,
        subsetRank,
        subsetOf: "Open Sans",
        name: `Open Sans ${subset}`,
        file: `@fontsource/open-sans/files/open-sans-${subset}-${weight}-normal.woff`,
    }))),
    ...Array.from({ length: 120 }, (_, subsetRank) => ({
        subsetRank,
        subsetOf: "Noto Sans JP",
        name: `Noto Sans JP ${subsetRank}`,
        file: `@fontsource-variable/noto-sans-jp/files/noto-sans-jp-${subsetRank}-wght-normal.woff2`,
    })),
    ...Array.from({ length: 10 }, (_, subsetRank) => ({
        subsetRank,
        weight: 400,
        subsetOf: "Noto Emoji",
        generic: "emoji" as const,
        name: `Noto Emoji ${subsetRank}`,
        file: `@fontsource-variable/noto-emoji/files/noto-emoji-${subsetRank}-wght-normal.woff2`,
    })),
];


export const yearRecapImageRenderer = Promise.all(fontSources.map(async ({ file, ...font }) => {
    return {
        ...font,
        data: await Bun.file(resolveFontFile(file)).arrayBuffer(),
    };
})).then(async (fonts) => {
    const renderer = new Renderer();
    await Promise.all(fonts.map(font => renderer.registerFont(font)));
    return renderer;
});


export const isWideRecapScope = (scope: YearRecap["scope"]): scope is typeof MediaType.MOVIES | typeof MediaType.SERIES => {
    return scope === MediaType.MOVIES || scope === MediaType.SERIES;
};


export const readMediaCoverBuffer = async (mediaType: MediaType, imageCover: string, src: string) => {
    const filename = getImageFilename(imageCover);
    if (filename === "default.jpg") return null;

    const cover = Bun.file(path.resolve(serverEnv.BASE_UPLOADS_LOCATION, `${mediaType}-covers`, filename));
    if (!await cover.exists()) return null;

    return { src, data: await cover.arrayBuffer() };
};


function RecapMetrics({ line, metrics }: { line: string; metrics: { value: string; label: string }[] }) {
    return (
        <div className="flex">
            {metrics.map(({ value, label }, index) =>
                <div
                    key={label}
                    className="flex min-w-0 flex-1 flex-col gap-1"
                    style={index > 0 ? { borderLeft: `1px solid ${line}`, paddingLeft: 24 } : undefined}
                >
                    <span
                        className="font-black leading-none"
                        style={{ fontFamily: displayFont, fontSize: value.length > 6 ? 47 : 61, whiteSpace: "nowrap" }}
                    >
                        {value}
                    </span>
                    <span className="text-[19px] font-bold tracking-[1px]">
                        {label}
                    </span>
                </div>
            )}
        </div>
    );
}


function RecapTitleList({ titles, scope }: { titles: YearRecapTitle[]; scope: YearRecap["scope"] }) {
    if (!titles.length) return null;

    const palette = palettes[scope];
    const overview = scope === "all";

    const light = overview || isWideRecapScope(scope);
    const heading = overview ? "TOP TITLES BY MEDIA" : `TOP 5 ${scope.toUpperCase()}`;

    return (
        <div className="flex flex-col">
            <div className="mb-3 flex items-center justify-between" style={{ color: light ? palette.ink : palette.accent }}>
                <span className={eyebrow}>
                    {heading}
                </span>
                {overview &&
                    <span className="text-[19px] font-bold tracking-[1px]">
                        TRACKED TIME
                    </span>
                }
            </div>
            {titles.map((title, index) => (
                <div
                    key={`${title.mediaType}-${title.mediaId}`}
                    className="flex h-15.75 items-center gap-4"
                    style={{ borderTop: `1px solid ${palette.line}` }}
                >
                    {overview ?
                        <div className="flex w-32.5 shrink-0 items-center gap-2">
                            <div className="size-3 rounded-full" style={{ backgroundColor: mediaColors[title.mediaType] }}/>
                            <span className="text-[22px] font-bold">
                                {capitalize(title.mediaType)}
                            </span>
                        </div>
                        :
                        <span className="w-10 shrink-0 text-[22px] font-bold">
                            {zeroPad(index + 1)}
                        </span>
                    }
                    <span className="min-w-0 flex-1 line-clamp-2 text-[30px] font-bold leading-none">
                        {title.name}
                    </span>
                    {overview || title.releaseDate
                        ? <span className="shrink-0 text-[23px]">
                            {overview
                                ? formatHours(title.hours, { onlyHours: true })
                                : title.releaseDate?.slice(0, 4)
                            }
                        </span>
                        : null
                    }
                </div>
            ))}
        </div>
    );
}


function OverviewRecap({ recap, time }: { recap: YearRecap; time: string }) {
    const palette = palettes.all;
    const leadMedia = recap.media[0];
    const hasTime = leadMedia && recap.totals.hours > 0;

    const metrics = [
        { value: time, label: "TRACKED TIME" },
        ...(hasTime ? [{ value: formatNumber(recap.totals.titleCount), label: "TITLES LOGGED" }] : []),
        { value: formatNumber(recap.totals.completions), label: "COMPLETIONS" },
    ];

    return (
        <>
            <div className="relative flex h-113 shrink-0 flex-col overflow-hidden px-14 pt-8" style={{ backgroundColor: palette.accent }}>
                {[175, 235, 295, 355, 415, 475, 535, 595].map((radius) => (
                    <div
                        key={radius}
                        className="absolute rounded-full"
                        style={{ border: "2px solid #8fd6aa", width: radius * 2, height: radius * 2, right: 120 - radius, bottom: 120 - radius }}
                    />
                ))}
                <span className={`${eyebrow} relative line-clamp-1`}>
                    {recap.user.name}’s year in media
                </span>
                <div className="relative mt-5 flex items-baseline">
                    <span className="text-[224px] font-black leading-none tracking-[-7px]" style={{ fontFamily: displayFont }}>
                        {hasTime
                            ? formatNumber(leadMedia.share, { locale: "en", maximumFractionDigits: 0 })
                            : formatNumber(recap.totals.titleCount)
                        }
                    </span>
                    {hasTime &&
                        <span className="ml-1 text-[142px] font-black leading-none" style={{ fontFamily: displayFont }}>
                            %
                        </span>
                    }
                </div>
                <span className="relative text-[47px] leading-tight" style={{ fontFamily: serifFont }}>
                    {hasTime
                        ? `of tracked time went to ${leadMedia.mediaType}.`
                        : "titles logged this year."
                    }
                </span>
                {hasTime &&
                    <div className="absolute inset-x-0 bottom-0 flex h-10.5" style={{ backgroundColor: palette.ink }}>
                        {recap.media.map(({ mediaType, share }) => share > 0 &&
                            <div
                                key={mediaType}
                                style={{ flexGrow: share, flexBasis: 0, backgroundColor: mediaColors[mediaType] }}
                            />
                        )}
                    </div>
                }
            </div>
            {hasTime &&
                <div className="flex justify-between gap-3 px-14 py-5" style={{ borderBottom: `1px solid ${palette.line}` }}>
                    {recap.media.map(({ mediaType, share }) =>
                        <div key={mediaType} className="flex items-center gap-2">
                            <div className="size-3 rounded-full" style={{ backgroundColor: mediaColors[mediaType] }}/>
                            <span className="text-[21px]">
                                {capitalize(mediaType)} <b>{formatPercent(share, { fractionDigits: 0 })}</b>
                            </span>
                        </div>
                    )}
                </div>}
            <div className="flex flex-1 flex-col justify-evenly gap-5 px-14 py-5">
                <RecapMetrics
                    metrics={metrics}
                    line={palette.line}
                />
                <RecapTitleList
                    scope="all"
                    titles={recap.topTitlesByMedia}
                />
            </div>
        </>
    );
}


interface CategoryRecapProps {
    time: string;
    recap: YearRecap;
    coverSrc?: string;
    backdropSrc?: string;
    scope: Exclude<YearRecap["scope"], "all">;
}


function CategoryRecap({ recap, scope, time, coverSrc, backdropSrc }: CategoryRecapProps) {
    const [lead] = recap.topTitles;
    const palette = palettes[scope];
    const topFive = recap.topTitles.slice(0, 5);

    const count = formatNumber(recap.totals.titleCount);
    const completions = { value: formatNumber(recap.totals.completions), label: "COMPLETIONS" };
    const logged = scope === "movies" ? "films logged" : scope === "manga" ? "manga titles logged" : `${scope} logged`;

    const wide = isWideRecapScope(scope);
    const hours = { value: time, label: "TRACKED TIME" };

    const wideMetrics = [
        hours,
        recap.totals.repeats > 0
            ? { value: formatNumber(recap.totals.repeats), label: "REWATCHES" }
            : completions,
    ];

    if (wide) {
        const showPosterFallback = !backdropSrc && Boolean(coverSrc);

        return (
            <>
                <div
                    style={{ backgroundColor: palette.ink, color: palette.paper }}
                    className="relative flex h-125 shrink-0 items-end justify-between gap-10 overflow-hidden px-14 pb-10"
                >
                    {backdropSrc &&
                        <>
                            <img
                                alt=""
                                src={backdropSrc}
                                className="absolute inset-0 size-full object-cover"
                            />
                            <div
                                className="absolute inset-0"
                                style={{ backgroundImage: "linear-gradient(to top, #161014 0%, #161014cc 25%, #16101400 78%)" }}
                            />
                        </>
                    }
                    {showPosterFallback &&
                        <>
                            <img
                                alt=""
                                src={coverSrc}
                                className="absolute inset-0 size-full object-cover"
                                style={{ filter: "blur(24px)", opacity: 0.35, transform: "scale(1.15)" }}
                            />
                            <div
                                className="absolute inset-0"
                                style={{ backgroundImage: "linear-gradient(to top, #161014 0%, #16101499 45%, #16101455 100%)" }}
                            />
                        </>
                    }

                    <div className="relative flex min-w-0 flex-1 flex-col">
                        <span className={`${eyebrow} line-clamp-1`} style={{ color: palette.accent }}>
                            {lead
                                ? `${recap.user.name}’s top ${scope === "movies" ? "film" : "series"}`
                                : recap.user.name
                            }
                        </span>

                        {lead &&
                            <span
                                style={{ fontFamily: serifFont, fontSize: backdropSrc || coverSrc ? 64 : 100 }}
                                className={`mt-2 leading-tight ${showPosterFallback ? "line-clamp-3" : "line-clamp-2"}`}
                            >
                                {lead.name}
                            </span>}
                    </div>

                    {showPosterFallback &&
                        <div
                            className="relative h-100 w-66.75 shrink-0 overflow-hidden rounded-lg"
                            style={{ border: `2px solid ${palette.accent}`, boxShadow: "0 18px 40px rgba(0, 0, 0, 0.55)" }}
                        >
                            <img
                                alt=""
                                src={coverSrc}
                                className="size-full object-cover"
                            />
                        </div>
                    }
                </div>
                <div className="flex flex-col px-14 pt-8">
                    <div className="mb-9 flex items-center justify-between gap-8">
                        <div className="flex min-w-0 items-baseline gap-4">
                            <span className="text-[156px] font-black leading-none" style={{ fontFamily: displayFont }}>
                                {count}
                            </span>
                            <span className="text-[38px]" style={{ fontFamily: serifFont }}>
                                {logged}
                            </span>
                        </div>
                        <div className="w-93.75 shrink-0">
                            <RecapMetrics
                                line={palette.line}
                                metrics={wideMetrics}
                            />
                        </div>
                    </div>
                    <RecapTitleList
                        scope={scope}
                        titles={topFive}
                    />
                </div>
            </>
        );
    }

    const reading = scope === "books" || scope === "manga";
    const readingSummary = reading ? recap.media[0] : undefined;

    const activity = readingSummary
        ? {
            label: `${readingSummary.progressUnit.toUpperCase()} READ`,
            value: formatNumber(readingSummary.progress, { locale: "en" }),
        }
        : hours;

    const showTime = !reading && recap.totals.hours > 0;
    const [timeValue, timeUnit] = time.includes(" ")
        ? time.split(" ")
        : [time.slice(0, -1), "hours"];

    const heroValue = showTime ? timeValue : count;
    const heroLabel = showTime
        ? `${timeUnit} of tracked ${scope === "games" ? "play" : "watching"}`
        : logged;

    return (
        <div className="flex flex-col gap-10 px-14 pt-10">
            <div className="flex h-160 items-start gap-9">
                <div className="flex min-w-0 flex-1 flex-col pt-8">
                    <span className={`${eyebrow} line-clamp-1`} style={{ color: palette.accent }}>
                        {recap.user.name}
                    </span>
                    <span
                        style={{ fontFamily: displayFont, color: palette.accent }}
                        className="mt-9 text-[194px] font-black leading-none tracking-[-5px]"
                    >
                        {heroValue}
                    </span>
                    <span className="mt-2 text-[37px] font-bold leading-tight">
                        {heroLabel}
                    </span>
                    <div className="mt-12 flex flex-col pt-7" style={{ borderTop: `1px solid ${palette.line}` }}>
                        <RecapMetrics
                            line={palette.line}
                            metrics={[showTime ? { value: count, label: logged.toUpperCase() } : activity, completions]}
                        />
                    </div>
                </div>
                {lead &&
                    <div
                        className="flex h-155 w-107.75 shrink-0 flex-col p-2.5"
                        style={{ backgroundColor: palette.accent, transform: "rotate(2deg)", boxShadow: "11px 12px #0005" }}
                    >
                        {coverSrc ?
                            <img
                                alt=""
                                src={coverSrc}
                                className="size-full object-cover"
                            />
                            :
                            <div className="flex size-full flex-col justify-center gap-4 p-7" style={{ backgroundColor: palette.paper }}>
                                <span className={eyebrow} style={{ color: palette.accent }}>
                                    TOP TITLE
                                </span>
                                <span className="line-clamp-5 text-[66px] leading-tight" style={{ fontFamily: serifFont }}>
                                    {lead.name}
                                </span>
                            </div>
                        }
                    </div>}
            </div>
            <RecapTitleList
                scope={scope}
                titles={topFive}
            />
        </div>
    );
}


export const renderYearRecapImage = async (recap: YearRecap, options?: { leadBackdropUrl?: string | null }) => {
    const { scope } = recap;

    const palette = palettes[scope];
    const lead = recap.topTitles[0];
    const wide = isWideRecapScope(scope);

    let backdrop: { src: string; data: Uint8Array } | null = null;
    if (wide && lead && options?.leadBackdropUrl) {
        try {
            const buffer = await fetchSafeImageBuffer(options.leadBackdropUrl);
            if (buffer) {
                await new Bun.Image(buffer).metadata();
                backdrop = { src: "recap-lead-backdrop", data: buffer };
            }
        }
        catch {
            backdrop = null;
        }
    }

    const cover = scope !== "all" && lead && !backdrop
        ? await readMediaCoverBuffer(lead.mediaType, lead.imageCover, "recap-lead-cover")
        : null;

    const heroImage = backdrop ?? cover;
    const time = formatContinuousTime(recap.totals.hours);

    const pixelRatio = scope !== "all" && !wide && lead ? 2 : 1;
    const scopeLabel = scope === "all" ? "ALL MEDIA" : scope.toUpperCase();

    const rendered = await render(
        <div className="flex size-full flex-col" style={{ fontFamily: bodyFont, backgroundColor: palette.paper, color: palette.ink }}>
            <div
                className="flex h-29.5 shrink-0 items-center justify-between px-14"
                style={{
                    borderBottom: `1px solid ${palette.line}`,
                    color: wide ? palette.paper : palette.ink,
                    backgroundColor: scope === "all" ? palette.accent : wide ? palette.ink : palette.paper,
                }}
            >
                <span className="text-[30px] font-bold tracking-[4px]">
                    MYLISTS
                </span>
                <span className="text-[22px] font-bold tracking-[2px]">
                    {recap.year} YEAR RECAP / {scopeLabel}
                </span>
            </div>

            {scope === "all" ?
                <OverviewRecap
                    time={time}
                    recap={recap}
                />
                :
                <CategoryRecap
                    time={time}
                    recap={recap}
                    scope={scope}
                    coverSrc={cover?.src}
                    backdropSrc={backdrop?.src}
                />
            }
            <div className="mx-14 mt-auto flex h-23.75 shrink-0 items-center" style={{ borderTop: `1px solid ${palette.line}` }}>
                <span className="text-[21px] font-bold tracking-[2px]">
                    MYLISTS.INFO
                </span>
            </div>
        </div>,
        {
            format: "png",
            emoji: "from-font",
            width: WIDTH * pixelRatio,
            height: HEIGHT * pixelRatio,
            devicePixelRatio: pixelRatio,
            images: heroImage ? [heroImage] : [],
            renderer: await yearRecapImageRenderer,
            jsx: { tailwindClassesProperty: "className" },
        },
    );

    // Downsample rotated edges to soften stair-stepping at export resolution
    const png = pixelRatio > 1
        ? await new Bun.Image(rendered).resize(WIDTH, HEIGHT, { filter: "box" }).png().bytes()
        : rendered;

    return {
        dataUrl: `data:image/png;base64,${Buffer.from(png).toString("base64")}`,
        filename: `${recap.user.name}-${recap.year}-${scope === "all" ? "all-media" : scope}-recap.png`,
    };
};
