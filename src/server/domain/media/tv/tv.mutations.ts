import {and, eq, type InferInsertModel} from "drizzle-orm";
import {Status, UpdateType} from "@/shared/utils/enums";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {LogPayload} from "@/shared/types/user-updates.types";
import {EpsPerSeasonType} from "@/shared/types/media-common.types";
import type {TvSeasonState} from "@/shared/schemas/user-media.schema";
import * as statsMutations from "@/server/domain/stats/stats.mutations";
import {getDbClient, withTransaction} from "@/server/database/async-storage";
import type {TvReads} from "@/server/domain/media/tv/tv.reads";
import {AnimeServerDefinition, SeriesServerDefinition} from "@/server/media-definitions/tv.definition";
import {attachTvSeasonEpisodes, getTvSeasonPosition, getTvSeasonTotals} from "@/shared/utils/media/tv-seasons";
import {TvList, TvListUpdate, TvType, UpdateTvWithDetails, UpsertTvWithDetails} from "@/server/domain/media/tv/tv.types";
import {EpsSeasonPayload, RatingPayload, RedoTvPayload, StatusPayload} from "@/shared/types/user-media.types";
import {
    createMediaMutations,
    insertMediaRelations,
    replaceMediaRelations,
    updateMediaRecord,
    upsertMediaRecord,
} from "@/server/domain/media/base/media.mutations";


type TvDefinition = AnimeServerDefinition | SeriesServerDefinition;


export function createTvMutations(
    reads: Pick<TvReads, "findById" | "findUserMedia" | "getMediaEpsPerSeason" | "getUserSeasons" | "getSeasonStates" | "getAllUsersWithMediaInTheirList">,
    definition: TvDefinition,
) {
    const { identity, persistence } = definition;

    type TListTableInsert = InferInsertModel<TvDefinition["persistence"]["tables"]["listTable"]>;

    function insertSeasonStates(listId: number, seasons: TvSeasonState[]) {
        const { seasonStateTable } = persistence.tables;

        if (!seasons.length) return;

        return getDbClient()
            .insert(seasonStateTable)
            .values(seasons.map(s => ({ ...s, listId })))
            .onConflictDoNothing()
            .run();
    }

    function bulkInsertUserMedia(rows: (TListTableInsert & { seasons?: TvSeasonState[] })[]) {
        const { listTable } = persistence.tables;

        return withTransaction(() => {
            const inserted = [];

            for (const { seasons, ...row } of rows) {
                const metadata = reads.getMediaEpsPerSeason(row.mediaId);
                const states = seasons ?? metadata.map(s => ({ season: s.season, redo: 0, rating: row.rating ?? null }));

                const totals = getTvSeasonTotals(attachTvSeasonEpisodes(states, metadata));

                const saved = getDbClient()
                    .insert(listTable)
                    .values({
                        ...row,
                        redo: totals.redo,
                        rating: totals.rating,
                    })
                    .onConflictDoNothing({ target: [listTable.userId, listTable.mediaId] })
                    .returning()
                    .get();

                if (!saved) continue;

                insertSeasonStates(saved.id, states);
                inserted.push(saved);
            }

            return inserted;
        });
    }

    function insertUserMedia(userId: number, media: TvType, newStatus: Status) {
        const { listTable } = persistence.tables;
        const epsPerSeason = reads.getMediaEpsPerSeason(media.id);

        let newTotal = 1;
        let newEpisode = 1;
        let newSeason = epsPerSeason[0].season;

        if (newStatus === Status.COMPLETED) {
            newSeason = epsPerSeason.at(-1)!.season;
            newEpisode = epsPerSeason.at(-1)!.episodes;
            newTotal = epsPerSeason.reduce((acc, curr) => acc + curr.episodes, 0);
        }
        else if (newStatus === Status.PLANNED || newStatus === Status.RANDOM) {
            newTotal = 0;
            newEpisode = 0;
        }

        const [newMedia] = getDbClient()
            .insert(listTable)
            .values({
                userId,
                total: newTotal,
                mediaId: media.id,
                status: newStatus,
                currentSeason: newSeason,
                currentEpisode: newEpisode,
            })
            .returning()
            .all();

        insertSeasonStates(newMedia.id, epsPerSeason.map(s => ({ season: s.season, redo: 0, rating: null })));

        return newMedia;
    }

    function storeMediaWithDetails({ mediaData, actorsData, seasonsData, networkData, genresData }: UpsertTvWithDetails) {
        const { mediaTable, actorTable, genreTable, epsPerSeasonTable, networkTable } = persistence.tables;
        const tx = getDbClient();
        const mediaId = upsertMediaRecord(tx, mediaTable, mediaData);

        insertMediaRelations(tx, actorTable, mediaId, actorsData);
        insertMediaRelations(tx, genreTable, mediaId, genresData);
        insertMediaRelations(tx, epsPerSeasonTable, mediaId, seasonsData);
        insertMediaRelations(tx, networkTable, mediaId, networkData);

        return mediaId;
    }

    function updateUsersWithMedia(mediaId: number, seasonsData: EpsPerSeasonType[], oldDuration: number, duration: number) {
        const { listTable } = persistence.tables;
        const oldSeasonsData = reads.getMediaEpsPerSeason(mediaId);

        seasonsData = [...seasonsData].sort((a, b) => a.season - b.season);

        if (JSON.stringify(oldSeasonsData) === JSON.stringify(seasonsData) && oldDuration === duration) {
            return;
        }

        const oldTotalEpisodes = oldSeasonsData.reduce((total, season) => total + season.episodes, 0);
        const newMaxSeason = Math.max(...seasonsData.map((season) => season.season), 0);
        const oldMaxSeason = Math.max(...oldSeasonsData.map((season) => season.season), 0);

        const hasNewSeason = newMaxSeason > oldMaxSeason;
        const usersWithMediaInTheirList = reads.getAllUsersWithMediaInTheirList(mediaId);

        const statesByList = new Map<number, ReturnType<TvReads["getUserSeasons"]>>();
        const seasonStates = reads.getSeasonStates(mediaId);

        for (const { listId, ...state } of seasonStates) {
            const states = statesByList.get(listId) ?? [];
            states.push(state);
            statesByList.set(listId, states);
        }

        for (const userMedia of usersWithMediaInTheirList) {
            const states = statesByList.get(userMedia.id) ?? [];
            const oldRedoTotal = getTvSeasonTotals(states).redoEpisodes;

            const absoluteProgress = Math.max(0, userMedia.total - oldRedoTotal);
            const shouldMoveToOnHold = hasNewSeason
                && userMedia.autoMoveCompletedTvToOnHold
                && userMedia.status === Status.COMPLETED
                && absoluteProgress >= oldTotalEpisodes;

            const existingSeasons = new Set(states.map(season => season.season));
            const addedSeasons = seasonsData.filter(season => !existingSeasons.has(season.season))
                .map(season => ({ season: season.season, redo: 0, rating: null }));

            insertSeasonStates(userMedia.id, addedSeasons);

            const newStates = attachTvSeasonEpisodes([...states, ...addedSeasons], seasonsData);
            const totals = getTvSeasonTotals(newStates);

            const newTotal = absoluteProgress + totals.redoEpisodes;
            const newPosition = getTvSeasonPosition(absoluteProgress, seasonsData);

            const status = shouldMoveToOnHold ? Status.ON_HOLD : userMedia.status;
            getDbClient()
                .update(listTable)
                .set({
                    total: newTotal,
                    redo: totals.redo,
                    rating: totals.rating,
                    currentSeason: newPosition.season,
                    currentEpisode: newPosition.episode,
                    status,
                })
                .where(and(eq(listTable.userId, userMedia.userId), eq(listTable.mediaId, mediaId)))
                .run();

            statsMutations.updateUserPreComputedStatsWithDelta(userMedia.userId, identity.mediaType, mediaId, {
                totalRedo: totals.redo - userMedia.redo,
                totalSpecific: newTotal - userMedia.total,
                timeSpent: newTotal * duration - userMedia.total * oldDuration,
                sumEntriesRated: (totals.rating ?? 0) - (userMedia.rating ?? 0),
                entriesRated: Number(totals.rating !== null) - Number(userMedia.rating !== null),
                ...(status !== userMedia.status
                    ? { statusCounts: { [userMedia.status]: -1, [status]: 1 } }
                    : {}),
            });
        }
    }

    function updateMediaWithDetails({ mediaData, actorsData, seasonsData, networkData, genresData }: UpdateTvWithDetails) {
        const { mediaTable, actorTable, genreTable, epsPerSeasonTable, networkTable } = persistence.tables;

        const tx = getDbClient();
        const previousMedia = tx
            .select()
            .from(mediaTable)
            .where(eq(mediaTable.apiId, mediaData.apiId))
            .get();

        if (!previousMedia) return false;

        const media = updateMediaRecord(tx, mediaTable, mediaData);
        if (!media) return false;

        replaceMediaRelations(tx, actorTable, media.id, actorsData);
        replaceMediaRelations(tx, genreTable, media.id, genresData);

        if (seasonsData && seasonsData.length > 0) {
            updateUsersWithMedia(media.id, seasonsData, previousMedia.duration, media.duration);
            replaceMediaRelations(tx, epsPerSeasonTable, media.id, seasonsData);
        }

        if (!seasonsData?.length && previousMedia.duration !== media.duration) {
            updateUsersWithMedia(media.id, reads.getMediaEpsPerSeason(media.id), previousMedia.duration, media.duration);
        }

        replaceMediaRelations(tx, networkTable, media.id, networkData);

        return true;
    }

    function updateRatingHandler(currentState: TvList, payload: RatingPayload): [TvListUpdate, LogPayload] {
        const seasons = reads.getUserSeasons(currentState.userId, currentState.mediaId);

        const requested = "seasonRating" in payload
            ? [payload.seasonRating]
            : seasons.filter(season => season.episodes !== null || payload.rating === null)
                .map(season => ({ season: season.season, rating: payload.rating }));

        const nextSeasons = new Map(seasons.map(season => [season.season, season]));
        const seasonChanges: NonNullable<TvListUpdate["seasonChanges"]> = [];

        for (const change of requested) {
            const season = nextSeasons.get(change.season);
            if (!season) throw rpcErrors.BAD_REQUEST({ message: "Invalid season number" });

            if (season.episodes === null && change.rating !== null) {
                throw rpcErrors.BAD_REQUEST({ message: "This season is no longer available. You can clear its rating." });
            }

            if (season.rating !== change.rating) {
                seasonChanges.push(change);
                nextSeasons.set(change.season, { ...season, rating: change.rating });
            }
        }

        const { rating } = getTvSeasonTotals([...nextSeasons.values()]);

        return [{ ...currentState, rating, seasonChanges }, null];
    }

    function updateRedoHandler(currentState: TvList, payload: RedoTvPayload): [TvListUpdate, LogPayload] {
        const seasons = reads.getUserSeasons(currentState.userId, currentState.mediaId);

        const oldTotals = getTvSeasonTotals(seasons);
        const nextSeasons = new Map(seasons.map(season => [season.season, season]));

        const seasonChanges: NonNullable<TvListUpdate["seasonChanges"]> = [];

        for (const change of payload.seasonRedos) {
            const season = nextSeasons.get(change.season);
            if (!season) throw rpcErrors.BAD_REQUEST({ message: "Invalid season number" });

            if (season.episodes === null && change.redo !== 0) {
                throw rpcErrors.BAD_REQUEST({ message: "This season is no longer available. You can clear its rewatches." });
            }

            if (season.redo !== change.redo) {
                seasonChanges.push(change);
                nextSeasons.set(change.season, { ...season, redo: change.redo });
            }
        }

        const totals = getTvSeasonTotals([...nextSeasons.values()]);

        return [
            { ...currentState, seasonChanges, redo: totals.redo, total: currentState.total + totals.redoEpisodes - oldTotals.redoEpisodes },
            { oldValue: oldTotals.redo, newValue: totals.redo },
        ];
    }

    function updateStatusHandler(currentState: TvList, payload: StatusPayload, media: TvType): [TvListUpdate, LogPayload] {
        const newState: TvListUpdate = { ...currentState, status: payload.status };
        const specialStatuses: Status[] = [Status.RANDOM, Status.PLANNED];

        const epsPerSeason = reads.getMediaEpsPerSeason(media.id);
        const logPayload = { oldValue: currentState.status, newValue: payload.status };

        if (specialStatuses.includes(currentState.status) && !specialStatuses.includes(newState.status)) {
            newState.currentSeason = epsPerSeason[0].season;
            newState.currentEpisode = 1;
            newState.total = 1;
        }

        if (payload.status === Status.COMPLETED) {
            const { redoEpisodes } = getTvSeasonTotals(reads.getUserSeasons(currentState.userId, media.id));
            newState.total = epsPerSeason.reduce((sum, season) => sum + season.episodes, 0) + redoEpisodes;

            newState.currentSeason = epsPerSeason.at(-1)!.season;
            newState.currentEpisode = epsPerSeason.at(-1)!.episodes;
        }
        else if (specialStatuses.includes(payload.status)) {
            newState.total = 0;
            newState.currentSeason = epsPerSeason[0].season;

            newState.redo = 0;
            newState.currentEpisode = 0;

            newState.seasonChanges = reads.getUserSeasons(currentState.userId, media.id)
                .filter(season => season.redo !== 0)
                .map(season => ({ season: season.season, redo: 0 }));
        }

        return [newState, logPayload];
    }

    function updateEpsSeasonsHandler(currentState: TvList, payload: EpsSeasonPayload, media: TvType): [TvList, LogPayload] {
        const seasons = reads.getMediaEpsPerSeason(media.id);
        const seasonNumber = payload.currentSeason ?? currentState.currentSeason;

        const season = seasons.find(season => season.season === seasonNumber);
        if (!season) throw rpcErrors.BAD_REQUEST({ message: "Invalid season number" });

        const episode = payload.currentEpisode ?? 1;
        if (episode > season.episodes) throw rpcErrors.BAD_REQUEST({ message: "Invalid episode" });

        const watched = seasons
            .filter(season => season.season < seasonNumber)
            .reduce((sum, season) => sum + season.episodes, 0) + episode;

        const { redoEpisodes } = getTvSeasonTotals(reads.getUserSeasons(currentState.userId, media.id));

        const lastSeason = seasons.at(-1)!;
        const completed = seasonNumber === lastSeason.season && episode > 0 && episode === lastSeason.episodes;

        return [
            {
                ...currentState,
                currentEpisode: episode,
                currentSeason: seasonNumber,
                total: watched + redoEpisodes,
                status: completed ? Status.COMPLETED : currentState.status,
            },
            { oldValue: [currentState.currentSeason, currentState.currentEpisode], newValue: [seasonNumber, episode] },
        ];
    }

    const baseMutations = createMediaMutations(definition, reads, {
        insertUserMedia,
        updateMediaWithDetails,
        handlers: {
            [UpdateType.REDO]: updateRedoHandler,
            [UpdateType.RATING]: updateRatingHandler,
            [UpdateType.STATUS]: updateStatusHandler,
            [UpdateType.TV]: updateEpsSeasonsHandler,
        },
        persistUserMediaUpdate: (userId, mediaId, updateData: Partial<TvListUpdate>, updateRow) => {
            const { seasonStateTable } = persistence.tables;
            const { seasonChanges = [], ...listData } = updateData;

            return withTransaction(() => {
                const newState = updateRow(userId, mediaId, listData);

                for (const { season, ...changes } of seasonChanges) {
                    getDbClient()
                        .update(seasonStateTable)
                        .set(changes)
                        .where(and(eq(seasonStateTable.listId, newState.id), eq(seasonStateTable.season, season)))
                        .run();
                }

                return newState;
            });
        },
    });

    return {
        ...baseMutations,
        bulkInsertUserMedia,
        storeMediaWithDetails,
        updateMediaWithDetails,
        updateRatingHandler,
        updateRedoHandler,
        updateStatusHandler,
        updateEpsSeasonsHandler,
    };
}


export type TvMutations = ReturnType<typeof createTvMutations>;
