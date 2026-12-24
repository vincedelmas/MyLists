import {pick} from "@/shared/utils/arrays-objects";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {LogPayload} from "@/shared/types/user-updates.types";
import {getTvSeasonTotals} from "@/shared/utils/media/tv-seasons";
import {MediaType, Status, UpdateType} from "@/shared/utils/enums";
import {withTransaction} from "@/server/database/async-storage";
import {saveImageFromUrl} from "@/server/core/images/image-saver";
import {TvRepository} from "@/server/domain/media/tv/tv.repository";
import {createMediaService} from "@/server/domain/media/base/media.service";
import {formatMyListsExportItems} from "@/server/domain/imports/mylists-format";
import {TvList, TvListUpdate, TvType} from "@/server/domain/media/tv/tv.types";
import {AnimeServerDefinition} from "@/server/media-definitions/tv.definition";
import {SeriesServerDefinition} from "@/server/media-definitions/tv.definition";
import {EpsSeasonPayload, RatingPayload, RedoTvPayload, StatusPayload} from "@/shared/types/user-media.types";
import {createMediaEditPayloadSchema, type EditMediaDetailsPayloadByType} from "@/shared/schemas/media-details.schema";


type TvDefinition = AnimeServerDefinition | SeriesServerDefinition;


export function createTvService(repository: TvRepository, definition: TvDefinition) {
    const { identity, service: servicePolicy } = definition;
    const editPayloadSchema = createMediaEditPayloadSchema(identity.mediaType, servicePolicy.editableFields);

    const service = createMediaService(repository, definition, {
        [UpdateType.REDO]: updateRedoHandler,
        [UpdateType.RATING]: updateRatingHandler,
        [UpdateType.STATUS]: updateStatusHandler,
        [UpdateType.TV]: updateEpsSeasonsHandler,
    });

    async function getMediaEditableFields(mediaId: number) {
        const { editableFields } = servicePolicy;

        const media = repository.findById(mediaId);
        if (!media) throw rpcErrors.NOT_FOUND();

        return {
            editableFields,
            fields: pick(media, editableFields.filter(field => field !== "imageCover")),
        };
    }

    function getMediaEpsPerSeason(mediaId: number) {
        return repository.getMediaEpsPerSeason(mediaId);
    }

    async function exportMediaList(userId: number) {
        const rows = await repository.exportMediaList(userId);
        return formatMyListsExportItems(rows, identity.mediaType, definition.ingestion.externalApiSource);
    }

    async function updateMediaEditableFields(mediaId: number, payload: EditMediaDetailsPayloadByType[typeof MediaType.SERIES | typeof MediaType.ANIME]) {
        const { coverDirectory } = identity;
        payload = editPayloadSchema.parse(payload);

        const media = repository.findById(mediaId);
        if (!media) throw rpcErrors.NOT_FOUND();

        const { imageCover, ...fields } = payload;
        const mediaData: Partial<TvType> & Pick<TvType, "apiId"> = { ...fields, apiId: media.apiId };

        if (imageCover) {
            mediaData.imageCover = await saveImageFromUrl({ dirSaveName: coverDirectory, imageUrl: imageCover });
        }

        withTransaction(() => repository.updateMediaWithDetails({ mediaData }));
    }

    function updateRatingHandler(currentState: TvList, payload: RatingPayload): [TvListUpdate, LogPayload] {
        const seasons = repository.getUserSeasons(currentState.userId, currentState.mediaId);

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
        const seasons = repository.getUserSeasons(currentState.userId, currentState.mediaId);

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

        const epsPerSeason = repository.getMediaEpsPerSeason(media.id);
        const logPayload = { oldValue: currentState.status, newValue: payload.status };

        if (specialStatuses.includes(currentState.status) && !specialStatuses.includes(newState.status)) {
            newState.currentSeason = epsPerSeason[0].season;
            newState.currentEpisode = 1;
            newState.total = 1;
        }

        if (payload.status === Status.COMPLETED) {
            const { redoEpisodes } = getTvSeasonTotals(repository.getUserSeasons(currentState.userId, media.id));
            newState.total = epsPerSeason.reduce((sum, season) => sum + season.episodes, 0) + redoEpisodes;

            newState.currentSeason = epsPerSeason.at(-1)!.season;
            newState.currentEpisode = epsPerSeason.at(-1)!.episodes;
        }
        else if (specialStatuses.includes(payload.status)) {
            newState.total = 0;
            newState.currentSeason = epsPerSeason[0].season;

            newState.redo = 0;
            newState.currentEpisode = 0;

            newState.seasonChanges = repository.getUserSeasons(currentState.userId, media.id)
                .filter(season => season.redo !== 0)
                .map(season => ({ season: season.season, redo: 0 }));
        }

        return [newState, logPayload];
    }

    function updateEpsSeasonsHandler(currentState: TvList, payload: EpsSeasonPayload, media: TvType): [TvList, LogPayload] {
        const seasons = repository.getMediaEpsPerSeason(media.id);
        const seasonNumber = payload.currentSeason ?? currentState.currentSeason;

        const season = seasons.find(season => season.season === seasonNumber);
        if (!season) throw rpcErrors.BAD_REQUEST({ message: "Invalid season number" });

        const episode = payload.currentEpisode ?? 1;
        if (episode > season.episodes) throw rpcErrors.BAD_REQUEST({ message: "Invalid episode" });

        const watched = seasons
            .filter(season => season.season < seasonNumber)
            .reduce((sum, season) => sum + season.episodes, 0) + episode;

        const { redoEpisodes } = getTvSeasonTotals(repository.getUserSeasons(currentState.userId, media.id));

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

    return {
        ...service,
        updateRedoHandler,
        updateRatingHandler,
        updateStatusHandler,
        getMediaEpsPerSeason,
        getMediaEditableFields,
        exportMediaList,
        updateEpsSeasonsHandler,
        updateMediaEditableFields,
        getUserSeasons: repository.getUserSeasons,
        bulkInsertUserMedia: repository.bulkInsertUserMedia,
    };
}


export type TvService = ReturnType<typeof createTvService>;
