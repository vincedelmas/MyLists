import * as z from "zod";
import {IMPORT_CONVERTER_URL, MYLISTS_IMPORT_VERSION} from "@/shared/utils/constants";
import {ApiProviderType, type ImportMediaType, MediaType} from "@/shared/utils/enums";


const COMMON_IMPORT_OMIT = {
    id: true,
    userId: true,
    mediaId: true,
    addedAt: true,
    customCover: true,
    lastUpdated: true,
    releaseNotificationsEnabled: true,
} as const;


type CommonImportOmitKey = keyof typeof COMMON_IMPORT_OMIT;
type TvExportOmitKey = "redo" | "total" | "rating" | "currentSeason" | "currentEpisode";

export type MyListsImportItemBase = z.infer<typeof myListsImportBaseItemSchema> & {
    mediaType: ImportMediaType;
    externalApiId: string | null;
};

export const MYLISTS_FORMAT_ERROR = `This file does not use the current MyLists JSON format (v${MYLISTS_IMPORT_VERSION}). ` +
    `Export your lists from Settings > Export & Cleanup or convert external files at ${IMPORT_CONVERTER_URL}`;

export const myListsImportEnvelopeSchema = z.object({
    items: z.array(z.unknown()),
    exportedAt: z.string().optional(),
    formatVersion: z.literal(MYLISTS_IMPORT_VERSION),
    source: z.string().trim().min(1).max(50).optional(),
});

export const myListsImportBaseItemSchema = z.object({
    releaseDate: z.string().trim().nullish().transform(v => v || null),
    mediaName: z.string().trim().min(1, "Media name cannot be empty").nullish().transform(v => v ?? null),
    externalApiSource: z.enum(ApiProviderType)
        .refine(v => v !== ApiProviderType.USERS, "Invalid external API source")
        .nullish().transform(v => v ?? null),
});

export const refineImportIdentity = (expectedProvider: ApiProviderType) => {
    type Data = {
        isbn?: string;
        imdbId?: string;
        steamAppId?: string;
        mediaName: string | null;
        externalApiId: string | null;
        externalApiSource: ApiProviderType | null;
    };

    return (data: Data, ctx: z.RefinementCtx) => {
        const fail = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });

        if (data.externalApiId && !data.externalApiSource) fail("externalApiSource", `externalApiSource must be "${expectedProvider}" when externalApiId is provided.`);
        if (data.externalApiSource && data.externalApiSource !== expectedProvider) fail("externalApiSource", `Expected externalApiSource "${expectedProvider}".`);
        if (data.externalApiSource && !data.externalApiId) fail("externalApiId", "externalApiId is required when externalApiSource is provided.");
        if (!data.externalApiId && !data.imdbId && !data.isbn && !data.steamAppId && !data.mediaName) {
            fail("mediaName", "Provide externalApiId, a universal ID (imdbId, isbn, steamAppId), or mediaName.");
        }
    };
};

const TV_EXPORT_OMIT_KEYS = new Set<string>(["redo", "total", "rating", "currentSeason", "currentEpisode"]);

export const formatMyListsExportItems = <TRow extends { externalApiId: string | number }>(
    rows: TRow[],
    mediaType: MediaType,
    extApiSource: ApiProviderType,
) => {
    const isTv = mediaType === MediaType.SERIES || mediaType === MediaType.ANIME;

    return rows.map((row) => {
        const cleaned = Object.fromEntries(
            Object.entries(row).filter(([key]) => !Object.hasOwn(COMMON_IMPORT_OMIT, key) && (!isTv || !TV_EXPORT_OMIT_KEYS.has(key))),
        );
        const base = { mediaType, externalApiSource: extApiSource, externalApiId: String(row.externalApiId) };

        return isTv
            ? { ...(cleaned as Omit<TRow, CommonImportOmitKey | TvExportOmitKey | "externalApiId">), ...base }
            : { ...(cleaned as Omit<TRow, CommonImportOmitKey | "externalApiId">), ...base };
    });
};

export const formatMyListsJsonExport = <TItem>(items: TItem[]) => ({
    items,
    source: "mylists",
    exportedAt: new Date().toISOString(),
    formatVersion: MYLISTS_IMPORT_VERSION,
});
