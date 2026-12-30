import type {TvReads} from "@/server/domain/media/tv/tv.reads";
import type {TvMutations} from "@/server/domain/media/tv/tv.mutations";
import type {TmdbTvProvider} from "@/server/api-providers/tmdb-tv.provider";
import {tvImportPayloadSchemas} from "@/server/domain/imports/media-import.schemas";
import {ApiProviderType, MediaType, Status, TvMediaType} from "@/shared/utils/enums";
import type {MediaIngestionService} from "@/server/api-providers/media-ingestion.service";
import {attachTvSeasonEpisodes, getTvSeasonPosition, getTvSeasonTotals} from "@/shared/utils/media/tv-seasons";
import type {ImportItemOutcome, ImportItemsSelect, MatchedImportItem} from "@/server/domain/imports/imports.types";
import {
    canMatchLocallyByName,
    filterImportCandidates,
    type MediaMatcher,
    parseImportReleaseYear,
    releaseDateMatches,
    resolveExternalBatches,
    writeMatchedItems,
} from "@/server/domain/imports/media.matcher";


type TypedMatch = MatchedImportItem & { mediaType: TvMediaType };


type TvMatcherTarget = {
    reads: Pick<TvReads, "findByApiIds" | "findByNames" | "getMediaEpsPerSeason">;
    mutations: Pick<TvMutations, "bulkInsertUserMedia">;
};


export const createTvMatcher = (
    targetMediaType: TvMediaType | "tv",
    tvModules: Partial<Record<TvMediaType, TvMatcherTarget>>,
    tvProvider: Pick<TmdbTvProvider, "search" | "findTvByImdbId" | "classifyTvByApiId">,
    ingestions: Partial<Record<TvMediaType, MediaIngestionService>>,
): MediaMatcher => {
    const targetTypes: readonly TvMediaType[] = targetMediaType === "tv"
        ? [MediaType.SERIES, MediaType.ANIME]
        : [targetMediaType];
    const label = targetMediaType === "tv" ? "TV show" : targetMediaType;

    const writeTypedMatches = (userId: number, matches: TypedMatch[]) => {
        const outcomes: ImportItemOutcome[] = [];
        for (const mediaType of targetTypes) {
            const group = matches.filter(match => match.mediaType === mediaType);
            if (group.length > 0) {
                outcomes.push(...writeTvMatches(tvModules[mediaType]!, userId, group, mediaType));
            }
        }
        return outcomes;
    };

    const matchLocally = (items: ImportItemsSelect[]) => {
        const matched: TypedMatch[] = [];
        let unresolved = items;

        // 1. Local TMDB ID lookup
        const apiIdCandidates = unresolved.filter(item => item.externalApiSource === ApiProviderType.TMDB && item.externalApiId);
        if (apiIdCandidates.length > 0) {
            const uniqueIds = [...new Set(apiIdCandidates.map(item => item.externalApiId!))];
            const rowsByType = targetTypes.map(mediaType => [
                mediaType,
                new Map(tvModules[mediaType]!.reads.findByApiIds(uniqueIds).map(row => [String(row.apiId), row.id])),
            ] as const);

            const next: ImportItemsSelect[] = [];
            for (const item of unresolved) {
                const hits = item.externalApiSource === ApiProviderType.TMDB && item.externalApiId
                    ? rowsByType.flatMap(([mediaType, map]) => {
                        const mediaId = map.get(item.externalApiId!);
                        return mediaId ? [{ mediaType, mediaId }] : [];
                    })
                    : [];

                if (hits.length === 1) matched.push({ item, ...hits[0] });
                else next.push(item);
            }
            unresolved = next;
        }

        // 2. Local name + date lookup
        const nameCandidates = unresolved.filter(item => canMatchLocallyByName(item, ApiProviderType.TMDB));
        if (nameCandidates.length > 0) {
            const uniqueNames = [...new Set(nameCandidates.map(item => item.name!.trim().toLowerCase()))];
            const byName = new Map<string, { id: number; releaseDate: string | null; mediaType: TvMediaType }[]>();

            for (const mediaType of targetTypes) {
                for (const row of tvModules[mediaType]!.reads.findByNames(uniqueNames)) {
                    const key = row.name.trim().toLowerCase();
                    const list = byName.get(key) ?? [];
                    list.push({ id: row.id, releaseDate: row.releaseDate, mediaType });
                    byName.set(key, list);
                }
            }

            const next: ImportItemsSelect[] = [];
            for (const item of unresolved) {
                if (!canMatchLocallyByName(item, ApiProviderType.TMDB)) {
                    next.push(item);
                    continue;
                }

                const hits = (byName.get(item.name!.trim().toLowerCase()) ?? [])
                    .filter(row => releaseDateMatches(row.releaseDate, item.releaseDate!));

                if (hits.length === 1) matched.push({ item, mediaId: hits[0].id, mediaType: hits[0].mediaType });
                else next.push(item);
            }
            unresolved = next;
        }

        return { matched, unresolved };
    };

    const resolveExternal = async (item: ImportItemsSelect): Promise<{ mediaType: TvMediaType; mediaId: number } | { statusReason: string }> => {
        if (item.externalApiSource === ApiProviderType.TMDB && item.externalApiId) {
            const mediaType = targetMediaType === "tv"
                ? await tvProvider.classifyTvByApiId(item.externalApiId)
                : targetMediaType;
            return { mediaType, mediaId: await ingestions[mediaType]!.storeFromExternal(item.externalApiId, false, true) };
        }

        const imdbId: string | undefined = item.payload.imdbId;
        if (imdbId) {
            const matches = (await tvProvider.findTvByImdbId(imdbId)).filter(match => targetTypes.includes(match.mediaType));
            if (matches.length === 0) return { statusReason: `No TMDB ${label} found for IMDb ID ${imdbId}` };
            if (matches.length > 1) return { statusReason: `Multiple TMDB ${label} found for IMDb ID ${imdbId}` };

            const { id, mediaType } = matches[0];
            return { mediaType, mediaId: await ingestions[mediaType]!.storeFromExternal(id, true, true) };
        }

        if (!item.name) return { statusReason: "TV API match not found" };

        const releaseYear = parseImportReleaseYear(item.releaseDate);
        const searchResults = await tvProvider.search(item.name, 1, {
            provider: ApiProviderType.TMDB,
            mediaType: MediaType.SERIES,
            ...(releaseYear !== undefined ? { releaseYear } : {}),
        });
        const candidates = filterImportCandidates(searchResults.data, targetTypes, item.releaseDate, item.name);

        if (candidates.length === 0) return { statusReason: "TV API match not found" };
        if (candidates.length > 1) return { statusReason: "TV API match is ambiguous" };

        const mediaType = candidates[0].itemType as TvMediaType;
        return { mediaType, mediaId: await ingestions[mediaType]!.storeFromExternal(candidates[0].id, true, true) };
    };

    return {
        writeMatched(userId, match, resolvedMediaType) {
            const tvType = (resolvedMediaType ?? (targetMediaType === "tv" ? MediaType.SERIES : targetMediaType)) as TvMediaType;
            const [outcome] = writeTvMatches(tvModules[tvType]!, userId, [match], tvType);
            return outcome;
        },

        async* match(context, items) {
            if (items.length === 0) return;

            const { matched, unresolved } = matchLocally(items);
            const internalOutcomes = writeTypedMatches(context.userId, matched);
            if (internalOutcomes.length > 0) yield internalOutcomes;

            for await (const batch of resolveExternalBatches({ items: unresolved, mediaLabel: "TV", resolveItem: resolveExternal })) {
                const outcomes = [
                    ...writeTypedMatches(context.userId, batch.matched),
                    ...batch.skipped,
                    ...batch.failed,
                ];
                if (outcomes.length > 0) yield outcomes;
            }
        },
    };
};


export const writeTvMatches = (
    tv: TvMatcherTarget,
    userId: number,
    matches: MatchedImportItem[],
    resolvedMediaType?: TvMediaType,
) => writeMatchedItems(
    userId,
    matches,
    (uid, { item, mediaId }) => {
        const schemaMediaType = resolvedMediaType ?? MediaType.SERIES;
        const {
            imdbId: _imdbId,
            rating: fallbackRating,
            seasons: rawSeasons,
            firstWatchProgress: rawProgress,
            ...listData
        } = tvImportPayloadSchemas[schemaMediaType].parse(item.payload);

        const seasons = tv.reads.getMediaEpsPerSeason(mediaId);
        const totalEpsAvailable = seasons.reduce((sum, season) => sum + season.episodes, 0);
        const isUnstarted = listData.status === Status.PLANNED || listData.status === Status.RANDOM;
        const hasExplicitProgress = rawProgress !== undefined && rawProgress > 0;
        const firstWatchProgress = isUnstarted || totalEpsAvailable === 0
            ? 0
            : Math.min(
                hasExplicitProgress
                    ? rawProgress
                    : listData.status === Status.COMPLETED ? totalEpsAvailable : 1,
                totalEpsAvailable,
            );
        const status = listData.status === Status.IN_PROGRESS && hasExplicitProgress && totalEpsAvailable > 0 && rawProgress >= totalEpsAvailable
            ? Status.COMPLETED
            : listData.status;
        const position = getTvSeasonPosition(firstWatchProgress, seasons);

        const completeStates = rawSeasons
            ? (() => {
                const existing = new Set(rawSeasons.map(s => s.season));
                return [
                    ...rawSeasons.map(s => (isUnstarted ? { ...s, redo: 0 } : s)),
                    ...seasons.filter(s => !existing.has(s.season)).map(s => ({ season: s.season, redo: 0, rating: null })),
                ];
            })()
            : seasons.map((season) => {
                const applyRating = fallbackRating != null
                    && status !== Status.PLANNED
                    && (firstWatchProgress === 0 || season.season <= position.season);

                return {
                    redo: 0,
                    season: season.season,
                    rating: applyRating ? fallbackRating : null,
                };
            });

        const totals = getTvSeasonTotals(attachTvSeasonEpisodes(completeStates, seasons));

        return {
            userId: uid,
            mediaId,
            ...listData,
            status,
            redo: totals.redo,
            rating: totals.rating,
            seasons: completeStates,
            currentSeason: position.season,
            currentEpisode: position.episode,
            total: isUnstarted ? 0 : firstWatchProgress + totals.redoEpisodes,
        };
    },
    tv.mutations.bulkInsertUserMedia,
    resolvedMediaType,
);
