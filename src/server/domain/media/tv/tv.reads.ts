import {Status} from "@/shared/utils/enums";
import {user, userMediaSettings} from "@/server/database/schema";
import {getDbClient} from "@/server/database/async-storage";
import {getTmdbBackdropUrl} from "@/server/core/images/image-url";
import {AddedMediaDetails} from "@/shared/types/media-common.types";
import type {TvSeasonState} from "@/shared/schemas/user-media.schema";
import {ReleaseCalendarItem} from "@/shared/types/release-calendar.types";
import {createMediaReads} from "@/server/domain/media/base/media.reads";
import type {ReleaseCalendarRange} from "@/shared/schemas/release-calendar.schema";
import {TvType} from "@/server/domain/media/tv/tv.types";
import {AnimeServerDefinition, SeriesServerDefinition} from "@/server/media-definitions/tv.definition";
import {and, asc, eq, getTableColumns, gte, inArray, isNotNull, lte, notInArray, or, sql} from "drizzle-orm";
import {mediaRelationArray, namedRelationArray} from "@/server/domain/media/base/media-relations.reads";


type TvDefinition = AnimeServerDefinition | SeriesServerDefinition;


export function createTvReads(definition: TvDefinition) {
    const { identity, ingestion, attribution, persistence } = definition;

    function exportMediaListRows(userId: number) {
        const { mediaTable, listTable, seasonStateTable, epsPerSeasonTable } = persistence.tables;

        return getDbClient()
            .select({
                ...getTableColumns(listTable),
                mediaName: mediaTable.name,
                releaseDate: mediaTable.releaseDate,
                externalApiId: sql<string>`${mediaTable.apiId}`,
                firstWatchProgress: sql<number>`${listTable.total} - COALESCE(SUM(${seasonStateTable.redo} * ${epsPerSeasonTable.episodes}), 0)`,
                seasons: sql`json_group_array(json_object(
                    'season', ${seasonStateTable.season}, 'rating', ${seasonStateTable.rating}, 'redo', ${seasonStateTable.redo}
                ) ORDER BY ${seasonStateTable.season}) FILTER (WHERE ${seasonStateTable.season} IS NOT NULL)`
                    .mapWith((value): TvSeasonState[] => JSON.parse(String(value))),
            }).from(listTable)
            .innerJoin(mediaTable, eq(mediaTable.id, listTable.mediaId))
            .leftJoin(seasonStateTable, eq(seasonStateTable.listId, listTable.id))
            .leftJoin(epsPerSeasonTable, and(
                eq(epsPerSeasonTable.mediaId, listTable.mediaId),
                eq(epsPerSeasonTable.season, seasonStateTable.season),
            ))
            .where(eq(listTable.userId, userId))
            .groupBy(listTable.id)
            .all();
    }

    function getSeasonStates(mediaId: number, userId?: number) {
        const { listTable, seasonStateTable, epsPerSeasonTable } = persistence.tables;

        return getDbClient()
            .select({
                redo: seasonStateTable.redo,
                listId: seasonStateTable.listId,
                rating: seasonStateTable.rating,
                season: seasonStateTable.season,
                episodes: epsPerSeasonTable.episodes,
            }).from(listTable)
            .innerJoin(seasonStateTable, eq(seasonStateTable.listId, listTable.id))
            .leftJoin(epsPerSeasonTable, and(
                eq(epsPerSeasonTable.mediaId, listTable.mediaId),
                eq(epsPerSeasonTable.season, seasonStateTable.season),
            ))
            .where(and(userId === undefined ? undefined : eq(listTable.userId, userId), eq(listTable.mediaId, mediaId)))
            .orderBy(asc(seasonStateTable.season))
            .all();
    }

    function getUserSeasons(userId: number, mediaId: number) {
        return getSeasonStates(mediaId, userId)
            .map(({ listId: _listId, ...state }) => state);
    }

    function getMediaEpsPerSeason(mediaId: number) {
        const { epsPerSeasonTable } = persistence.tables;

        return getDbClient()
            .select({
                season: epsPerSeasonTable.season,
                episodes: epsPerSeasonTable.episodes,
            })
            .from(epsPerSeasonTable)
            .where(eq(epsPerSeasonTable.mediaId, mediaId))
            .orderBy(asc(epsPerSeasonTable.season))
            .all();
    }

    function getMediaIdsToBeRefreshed(apiIds: number[]) {
        const { mediaTable } = persistence.tables;
        const staleAfter = `-${ingestion.refresh.staleAfterDays} days`;

        const airedCondition = and(
            isNotNull(mediaTable.nextEpisodeToAir),
            lte(mediaTable.nextEpisodeToAir, sql`date('now')`),
        );

        const staleListCondition = apiIds.length > 0
            ? and(inArray(mediaTable.apiId, apiIds), lte(mediaTable.lastApiUpdate, sql`datetime('now', ${staleAfter})`))
            : undefined;

        const refreshCriteria = staleListCondition ? or(staleListCondition, airedCondition) : airedCondition;

        return getDbClient()
            .select({ apiId: mediaTable.apiId })
            .from(mediaTable)
            .where(and(eq(mediaTable.lockStatus, false), refreshCriteria))
            .all()
            .map((m) => m.apiId);
    }

    function getUpcomingMedia(userId?: number, maxAWeek?: boolean) {
        const { mediaTable, listTable, epsPerSeasonTable } = persistence.tables;

        return getDbClient()
            .select({
                mediaId: mediaTable.id,
                userId: listTable.userId,
                mediaName: mediaTable.name,
                date: mediaTable.nextEpisodeToAir,
                seasonToAir: mediaTable.seasonToAir,
                episodeToAir: mediaTable.episodeToAir,
                lastEpisode: epsPerSeasonTable.episodes,
            })
            .from(mediaTable)
            .innerJoin(listTable, eq(listTable.mediaId, mediaTable.id))
            .leftJoin(epsPerSeasonTable, and(
                eq(epsPerSeasonTable.mediaId, mediaTable.id),
                eq(epsPerSeasonTable.season, mediaTable.seasonToAir),
            ))
            .innerJoin(userMediaSettings, and(
                eq(userMediaSettings.userId, listTable.userId),
                eq(userMediaSettings.mediaType, identity.mediaType),
            ))
            .where(and(
                userId === undefined ? and(
                    eq(userMediaSettings.active, true),
                    eq(listTable.releaseNotificationsEnabled, true),
                    eq(userMediaSettings.releaseNotificationsEnabled, true),
                ) : undefined,
                userId ? eq(listTable.userId, userId) : undefined,
                notInArray(listTable.status, [Status.DROPPED, Status.RANDOM]),
                gte(mediaTable.nextEpisodeToAir, sql`date('now')`),
                maxAWeek ? lte(mediaTable.nextEpisodeToAir, sql`date('now', '+7 days')`) : undefined,
            ))
            .orderBy(asc(mediaTable.nextEpisodeToAir))
            .all();
    }

    function getReleaseCalendarMedia(userId: number, { startDate, endDate }: ReleaseCalendarRange): ReleaseCalendarItem[] {
        const { mediaTable, listTable } = persistence.tables;

        return getDbClient()
            .select({
                mediaId: mediaTable.id,
                status: listTable.status,
                mediaName: mediaTable.name,
                imageCover: mediaTable.imageCover,
                seasonToAir: mediaTable.seasonToAir,
                episodeToAir: mediaTable.episodeToAir,
                date: sql<string>`${mediaTable.nextEpisodeToAir}`,
                mediaType: sql<TvDefinition["identity"]["mediaType"]>`${identity.mediaType}`,
            })
            .from(mediaTable)
            .innerJoin(listTable, eq(listTable.mediaId, mediaTable.id))
            .where(and(
                eq(listTable.userId, userId),
                lte(mediaTable.nextEpisodeToAir, endDate),
                gte(mediaTable.nextEpisodeToAir, startDate),
                gte(mediaTable.nextEpisodeToAir, sql`date('now')`),
                notInArray(listTable.status, [Status.DROPPED, Status.RANDOM]),
            ))
            .orderBy(asc(mediaTable.nextEpisodeToAir), asc(mediaTable.name))
            .all();
    }

    function findAllAssociatedDetails(mediaId: number) {
        const { mediaTable, actorTable, genreTable, epsPerSeasonTable, networkTable } = persistence.tables;

        const details = getDbClient()
            .select({
                ...getTableColumns(mediaTable),
                actors: namedRelationArray(actorTable, mediaTable.id),
                genres: namedRelationArray(genreTable, mediaTable.id),
                epsPerSeason: mediaRelationArray(epsPerSeasonTable, mediaTable.id, {
                    season: epsPerSeasonTable.season,
                    episodes: epsPerSeasonTable.episodes,
                }, epsPerSeasonTable.season),
                networks: namedRelationArray(networkTable, mediaTable.id),
            })
            .from(mediaTable)
            .where(eq(mediaTable.id, mediaId))
            .get();

        if (!details) return;

        const result: TvType & AddedMediaDetails = {
            ...details,
            providerData: {
                name: attribution.name,
                url: `${attribution.mediaUrl}${details.apiId}`,
                backdropUrl: getTmdbBackdropUrl(details.backdropPath),
            },
        };

        return result;
    }

    function getAllUsersWithMediaInTheirList(mediaId: number) {
        const { listTable } = persistence.tables;

        return getDbClient()
            .select({
                ...getTableColumns(listTable),
                autoMoveCompletedTvToOnHold: user.autoMoveCompletedTvToOnHold,
            })
            .from(listTable)
            .innerJoin(user, eq(listTable.userId, user.id))
            .where(eq(listTable.mediaId, mediaId))
            .all();
    }

    const baseReads = createMediaReads(definition, { findAllAssociatedDetails, exportMediaListRows });

    return {
        ...baseReads,
        getSeasonStates,
        getUserSeasons,
        getUpcomingMedia,
        getReleaseCalendarMedia,
        getMediaEpsPerSeason,
        getMediaIdsToBeRefreshed,
        findAllAssociatedDetails,
        getAllUsersWithMediaInTheirList,
    };
}


export type TvReads = ReturnType<typeof createTvReads>;
