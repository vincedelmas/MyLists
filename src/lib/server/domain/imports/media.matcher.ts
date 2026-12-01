import {logger} from "@/lib/server/core/logger";
import {formatDateForDb} from "@/lib/utils/formatting/date";
import type {ProviderSearchResult} from "@/lib/types/provider.types";
import type {MediaQueries} from "@/lib/server/domain/media/base/media.queries";
import {ApiProviderType, ImportItemStatus, MediaType} from "@/lib/utils/enums";
import {ProviderRequestError} from "@/lib/server/api-providers/api/provider-error";
import type {ImportItemOutcome, ImportItemsSelect, MatchedImportItem} from "@/lib/types/imports.types";


export interface MediaMatcher {
    match(context: { jobId: number; userId: number }, items: ImportItemsSelect[]): AsyncGenerator<ImportItemOutcome[], void, unknown>;
    writeMatched(userId: number, match: MatchedImportItem, resolvedMediaType?: MediaType): Promise<ImportItemOutcome>;
}


interface ExternalBatchesParams<TMatch> {
    mediaLabel: string;
    batchSize?: number;
    items: ImportItemsSelect[];
    resolveItem: (item: ImportItemsSelect) => Promise<TMatch | { statusReason: string }>;
}


interface MediaMatcherParams<TRow> {
    mediaLabel: string;
    batchSize?: number;
    apiProvider: ApiProviderType;
    toRow: (userId: number, match: MatchedImportItem) => TRow;
    resolveExternal: (item: ImportItemsSelect) => Promise<{ mediaId: number } | { statusReason: string }>;
    mediaService: Pick<MediaQueries, "findByApiIds" | "findByNames"> & { bulkInsertUserMedia(rows: TRow[]): Promise<{ mediaId: number }[]> };
}


export async function writeMatchedItems<TRow>(
    userId: number,
    matches: MatchedImportItem[],
    toRow: (userId: number, match: MatchedImportItem) => TRow,
    insertRows: (rows: TRow[]) => Promise<{ mediaId: number }[]>,
    resolvedMediaType?: MediaType,
): Promise<ImportItemOutcome[]> {
    if (matches.length === 0) return [];

    const rows = matches.map(match => toRow(userId, match));
    const inserted = await insertRows(rows);
    const insertedMediaIds = new Set(inserted.map(row => row.mediaId));
    const claimedMediaIds = new Set<number>();

    return matches.map(({ item, mediaId }) => {
        const isNewlyAdded = insertedMediaIds.has(mediaId) && !claimedMediaIds.has(mediaId);
        if (isNewlyAdded) claimedMediaIds.add(mediaId);

        return {
            itemId: item.id,
            matchedMediaId: mediaId,
            ...(resolvedMediaType ? { mediaType: resolvedMediaType } : {}),
            status: isNewlyAdded ? ImportItemStatus.COMPLETED : ImportItemStatus.EXISTING,
            ...(isNewlyAdded ? {} : { statusReason: "Already in your list" }),
        };
    });
}


export const parseImportReleaseYear = (releaseDate: string | null) => {
    const match = releaseDate?.trim().match(/^(\d{4})(?:-\d{2})?(?:-\d{2})?$/);
    return match ? Number(match[1]) : undefined;
};


export const releaseDateMatches = (mediaReleaseDate: string | null, importReleaseDate: string) => {
    if (!mediaReleaseDate) return false;
    const expected = importReleaseDate.trim();
    return mediaReleaseDate.trim().slice(0, expected.length) === expected;
};


export const canMatchLocallyByName = (item: ImportItemsSelect, apiProviderType?: ApiProviderType) => Boolean(
    item.name?.trim()
    && parseImportReleaseYear(item.releaseDate) !== undefined
    && !item.payload.imdbId
    && !item.payload.isbn
    && !item.payload.steamAppId
    && !(apiProviderType && item.externalApiSource === apiProviderType && item.externalApiId),
);


export const logImportResolutionError = (mediaLabel: string, item: ImportItemsSelect, error: unknown) => {
    logger.warn({
        err: error,
        name: item.name,
        itemId: item.id,
        jobId: item.jobId,
        isbn: item.payload.isbn,
        mediaType: item.mediaType,
        imdbId: item.payload.imdbId,
        releaseDate: item.releaseDate,
        externalApiId: item.externalApiId,
        steamAppId: item.payload.steamAppId,
        externalApiSource: item.externalApiSource,
    }, `${mediaLabel} import API resolution failed`);
};


export async function* resolveExternalBatches<TMatch extends { mediaId: number }>(props: ExternalBatchesParams<TMatch>) {
    const { items, mediaLabel, resolveItem, batchSize = 50 } = props;

    let count = 0;
    let failed: ImportItemOutcome[] = [];
    let skipped: ImportItemOutcome[] = [];
    let matched: ({ item: ImportItemsSelect } & TMatch)[] = [];

    const flush = () => {
        const batch = { matched, skipped, failed };
        count = 0;
        failed = [];
        matched = [];
        skipped = [];

        return batch;
    };

    for (const item of items) {
        try {
            const result = await resolveItem(item);
            if ("statusReason" in result) {
                skipped.push({
                    itemId: item.id,
                    matchedMediaId: null,
                    status: ImportItemStatus.SKIPPED,
                    statusReason: result.statusReason,
                });
            }
            else {
                matched.push({ item, ...result });
            }
        }
        catch (error) {
            if (error instanceof ProviderRequestError && error.details.kind !== "item") {
                if (count > 0) yield flush();
                throw error;
            }

            logImportResolutionError(mediaLabel, item, error);
            failed.push({
                itemId: item.id,
                matchedMediaId: null,
                status: ImportItemStatus.FAILED,
                statusReason: "API failed for this media",
            });
        }

        count++;
        if (count >= batchSize) yield flush();
    }

    if (count > 0) yield flush();
}


export const matchInternalByApiId = async (items: ImportItemsSelect[], apiProviderType: ApiProviderType, mediaService: Pick<MediaQueries, "findByApiIds">) => {
    const candidates = items.filter(item => item.externalApiSource === apiProviderType && item.externalApiId);
    if (candidates.length === 0) return { matched: [] as MatchedImportItem[], unresolved: items };

    const uniqueApiIds = [...new Set(candidates.map(item => item.externalApiId!))];
    const mediaRows = await mediaService.findByApiIds(uniqueApiIds);
    const mediaIdByApiId = new Map(mediaRows.map(media => [String(media.apiId), media.id]));

    const matched: MatchedImportItem[] = [];
    const unresolved: ImportItemsSelect[] = [];

    for (const item of items) {
        const mediaId = item.externalApiSource === apiProviderType && item.externalApiId
            ? mediaIdByApiId.get(item.externalApiId)
            : undefined;

        if (mediaId) matched.push({ item, mediaId });
        else unresolved.push(item);
    }

    return { matched, unresolved };
};


export const matchInternalByNameDate = async (items: ImportItemsSelect[], mediaService: Pick<MediaQueries, "findByNames">, apiProviderType?: ApiProviderType) => {
    const candidates = items.filter(item => canMatchLocallyByName(item, apiProviderType));
    if (candidates.length === 0) return { matched: [] as MatchedImportItem[], unresolved: items };

    const uniqueNames = [...new Set(candidates.map(item => item.name!.trim().toLowerCase()))];
    const mediaRows = await mediaService.findByNames(uniqueNames);
    const mediaByName = new Map<string, typeof mediaRows>();

    for (const media of mediaRows) {
        const key = media.name.trim().toLowerCase();
        const group = mediaByName.get(key) ?? [];
        group.push(media);
        mediaByName.set(key, group);
    }

    const matched: MatchedImportItem[] = [];
    const unresolved: ImportItemsSelect[] = [];

    for (const item of items) {
        if (!canMatchLocallyByName(item, apiProviderType)) {
            unresolved.push(item);
            continue;
        }

        const dateMatches = (mediaByName.get(item.name!.trim().toLowerCase()) ?? [])
            .filter(media => releaseDateMatches(media.releaseDate, item.releaseDate!));

        if (dateMatches.length === 1) matched.push({ item, mediaId: dateMatches[0].id });
        else unresolved.push(item);
    }

    return { matched, unresolved };
};


export const filterImportCandidates = (candidates: ProviderSearchResult[], mediaType: MediaType | readonly MediaType[], releaseDate: string | null, name?: string) => {
    const title = name?.trim().toLowerCase();
    const allowedTypes = Array.isArray(mediaType) ? mediaType : [mediaType];

    return candidates.filter((candidate) => {
        if (!allowedTypes.includes(candidate.itemType as MediaType)) return false;
        if (title !== undefined && candidate.name.trim().toLowerCase() !== title) return false;
        if (!releaseDate) return true;

        const candidateDate = typeof candidate.date === "number"
            ? formatDateForDb(candidate.date)
            : candidate.date;

        return !!candidateDate && String(candidateDate).startsWith(releaseDate);
    });
};


export const createMediaMatcher = <TRow>(params: MediaMatcherParams<TRow>): MediaMatcher => {
    const { mediaLabel, batchSize = 50, apiProvider, toRow, mediaService, resolveExternal } = params;

    return {
        async writeMatched(userId, match) {
            const [outcome] = await writeMatchedItems(userId, [match], toRow, mediaService.bulkInsertUserMedia);
            return outcome;
        },

        async* match(context, items) {
            if (items.length === 0) return;

            const byId = await matchInternalByApiId(items, apiProvider, mediaService);
            const byName = await matchInternalByNameDate(byId.unresolved, mediaService, apiProvider);
            const internalOutcomes = await writeMatchedItems(context.userId, [...byId.matched, ...byName.matched], toRow, mediaService.bulkInsertUserMedia);

            if (internalOutcomes.length > 0) yield internalOutcomes;

            for await (const batch of resolveExternalBatches({ items: byName.unresolved, mediaLabel, batchSize, resolveItem: resolveExternal })) {
                const outcomes = [
                    ...await writeMatchedItems(context.userId, batch.matched, toRow, mediaService.bulkInsertUserMedia),
                    ...batch.skipped,
                    ...batch.failed,
                ];
                if (outcomes.length > 0) yield outcomes;
            }
        },
    };
};
