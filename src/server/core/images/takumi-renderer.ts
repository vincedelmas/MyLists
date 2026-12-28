import path from "node:path";
import {serverEnv} from "@/server/env";
import {Renderer} from "takumi-js/node";
import {lazy} from "@/server/core/lazy";
import {createRequire} from "node:module";
import type {FontDetails} from "takumi-js";
import type {MediaType} from "@/shared/utils/enums";
import {getImageFilename} from "@/server/core/images/image-url";


export const bodyFont = "Open Sans, Noto Sans JP, Noto Emoji";
export const serifFont = `"Source Serif 4", ${bodyFont}`;
export const displayFont = `Fira Sans Condensed, ${bodyFont}`;


const fontWeights = [400, 700] as const;
const resolveDependency = createRequire(import.meta.url).resolve;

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


export const getTakumiRenderer = lazy(async () => {
    const fonts = await Promise.all(fontSources.map(async ({ file, ...font }) => ({
        ...font,
        data: await Bun.file(resolveFontFile(file)).arrayBuffer(),
    })));

    const renderer = new Renderer();
    await Promise.all(fonts.map(font => renderer.registerFont(font)));
    return renderer;
});


export const readMediaCoverBuffer = async (mediaType: MediaType, imageCover: string, src: string) => {
    const filename = getImageFilename(imageCover);
    if (filename === "default.jpg") return null;

    const cover = Bun.file(path.resolve(serverEnv.BASE_UPLOADS_LOCATION, `${mediaType}-covers`, filename));
    if (!await cover.exists()) return null;

    return { src, data: await cover.arrayBuffer() };
};
