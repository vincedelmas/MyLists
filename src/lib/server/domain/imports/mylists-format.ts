import * as z from "zod";
import {IMPORT_CONVERTER_URL, MYLISTS_IMPORT_VERSION} from "@/lib/utils/constants";
import {ApiProviderType, type ImportMediaType, MediaType} from "@/lib/utils/enums";


export {MYLISTS_IMPORT_VERSION};


type ExportRow = {
    id?: number;
    userId?: number;
    mediaId?: number;
    mediaName: string;
    redo?: number | null;
    total?: number | null;
    rating?: number | null;
    addedAt?: string | null;
    releaseDate: string | null;
    lastUpdated?: string | null;
    customCover?: string | null;
    currentSeason?: number | null;
    externalApiId: string | number;
    currentEpisode?: number | null;
    releaseNotificationsEnabled?: boolean;
};

export type MyListsImportItemBase = {
    mediaName: string | null;
    mediaType: ImportMediaType;
    releaseDate: string | null;
    externalApiId: string | null;
    externalApiSource: ApiProviderType | null;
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
    }

    return (data: Data, ctx: z.RefinementCtx) => {
        if (data.externalApiId && !data.externalApiSource) {
            ctx.addIssue({
                code: "custom",
                path: ["externalApiSource"],
                message: `externalApiSource must be "${expectedProvider}" when externalApiId is provided.`,
            });
        }

        if (data.externalApiSource && data.externalApiSource !== expectedProvider) {
            ctx.addIssue({
                code: "custom",
                path: ["externalApiSource"],
                message: `Expected externalApiSource "${expectedProvider}".`,
            });
        }

        if (data.externalApiSource && !data.externalApiId) {
            ctx.addIssue({
                code: "custom",
                path: ["externalApiId"],
                message: "externalApiId is required when externalApiSource is provided.",
            });
        }

        if (!data.externalApiId && !data.imdbId && !data.isbn && !data.steamAppId && !data.mediaName) {
            ctx.addIssue({
                code: "custom",
                path: ["mediaName"],
                message: "Provide externalApiId, a universal ID (imdbId, isbn, steamAppId), or mediaName.",
            });
        }
    };
}


export const formatMyListsExportItems = <TRow extends ExportRow>(rows: TRow[], mediaType: MediaType, extApiSource: ApiProviderType) => {
    const isTv = mediaType === MediaType.SERIES || mediaType === MediaType.ANIME;

    return rows.map((row) => {
        const {
            id: _id,
            userId: _userId,
            mediaId: _mediaId,
            addedAt: _addedAt,
            customCover: _customCover,
            lastUpdated: _lastUpdated,
            releaseNotificationsEnabled: _notifications,
            ...rest
        } = row;

        if (isTv) {
            const {
                redo: _redo,
                total: _total,
                rating: _rating,
                currentSeason: _currentSeason,
                currentEpisode: _currentEpisode,
                ...tvRest
            } = rest;

            return {
                ...tvRest,
                mediaType,
                externalApiSource: extApiSource,
                externalApiId: String(row.externalApiId),
            };
        }

        return {
            ...rest,
            mediaType,
            externalApiSource: extApiSource,
            externalApiId: String(row.externalApiId),
        };
    });
};


export const formatMyListsJsonExport = <TItem>(items: TItem[]) => ({
    items,
    source: "mylists",
    exportedAt: new Date().toISOString(),
    formatVersion: MYLISTS_IMPORT_VERSION,
});
