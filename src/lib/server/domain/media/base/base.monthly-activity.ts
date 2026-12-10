import {and, eq, inArray, sql} from "drizzle-orm";
import {DeltaStats} from "@/lib/types/stats.types";
import {AnySQLiteColumn} from "drizzle-orm/sqlite-core";
import {getDbClient} from "@/lib/server/database/async-storage";
import {MediaType, Status, UpdateType} from "@/lib/utils/enums";
import type {MonthlyActivityMediaRef} from "@/lib/types/activity.types";
import type {MediaQueries} from "@/lib/server/domain/media/base/media.queries";
import {getMediaDefinition} from "@/lib/media-definitions/definition.registry";
import {createMediaListQueries} from "@/lib/server/domain/media/base/media-list.queries";
import {AnyServerMediaDefinition} from "@/lib/media-definitions/base/media.definition.server";


type Registry = {
    get(mediaType: MediaType): MediaMonthlyActivity;
};


type Contributions = {
    mediaId: number;
    progressGained: number
}[];


type CreateMonthlyActivityOptions = {
    definition: AnyServerMediaDefinition;
    repository: Pick<MediaQueries, "findById" | "findUserMedia">;
};


type MonthlyActivityMedia = {
    id: number;
    name: string;
    imageCover: string;
    rating: number | null;
    duration: number | null;
    favorite: boolean | null;
    releaseDate: string | null;
};


export const resolveMonthlyActivityMedia = async (activities: MonthlyActivityMediaRef[], registry: Registry, userId?: number) => {
    const mediaTypes = [...new Set(activities.map((a) => a.mediaType))];
    const mediaDetailsByType = new Map<MediaType, Map<number, MonthlyActivityMedia>>();

    await Promise.all(mediaTypes.map(async (mediaType) => {
        const mediaIds = activities
            .filter((activity) => activity.mediaType === mediaType)
            .map((activity) => activity.mediaId);

        const mediaDetails = await registry.get(mediaType).getMediaByIds(mediaIds, userId);
        mediaDetailsByType.set(mediaType, new Map(mediaDetails.map((media) => [media.id, media])));
    }));

    return mediaDetailsByType;
};


export const createMediaMonthlyActivity = ({ definition, repository }: CreateMonthlyActivityOptions) => {
    const mediaType = definition.identity.mediaType;
    const progressDefinition = getMediaDefinition(mediaType).progress;

    const timing = progressDefinition.timing;
    const listQueries = createMediaListQueries(definition);
    const mediaTable = definition.repository.tables.mediaTable;
    const durationColumn = "duration" in mediaTable
        ? mediaTable.duration as AnySQLiteColumn<{ data: number; notNull: true }>
        : undefined;
    const progressFromDelta = timing.kind === "stored-minutes"
        ? (delta: DeltaStats) => delta.timeSpent ?? 0
        : (delta: DeltaStats) => delta.totalSpecific ?? 0;

    function progressToMinutes(progressGained: number, duration?: number | null) {
        switch (timing.kind) {
            case "fixed":
                return progressGained * timing.minutesPerUnit;
            case "media-duration":
                return progressGained * (duration ?? timing.fallbackMinutes);
            case "stored-minutes":
                return progressGained;
        }
    }

    return {
        mediaType,

        progressToMinutes,

        progressFromDelta,

        async getMediaByIds(mediaIds: number[], userId?: number): Promise<MonthlyActivityMedia[]> {
            const { listTable, mediaTable } = definition.repository.tables;

            const uniqueMediaIds = [...new Set(mediaIds)];
            if (uniqueMediaIds.length === 0) return [];

            const selection = {
                id: mediaTable.id,
                name: mediaTable.name,
                imageCover: mediaTable.imageCover,
                releaseDate: mediaTable.releaseDate,
                duration: durationColumn ? durationColumn : sql<null>`NULL`,
            };

            if (!userId) {
                const media = await getDbClient()
                    .select(selection)
                    .from(mediaTable)
                    .where(inArray(mediaTable.id, uniqueMediaIds));

                return media.map((item) => ({ ...item, rating: null, favorite: null }));
            }

            const media: Array<MonthlyActivityMedia & {
                hasListEntry: number | null;
                customCover: string | null;
                customTitle: string | null;
                customReleaseDate: string | null;
            }> = await getDbClient()
                .select({
                    ...selection,
                    rating: listTable.rating,
                    hasListEntry: listTable.id,
                    favorite: listTable.favorite,
                    customCover: listTable.customCover,
                    customTitle: listTable.customTitle ? listTable.customTitle : sql<string | null>`NULL`,
                    customReleaseDate: listTable.customReleaseDate ? listTable.customReleaseDate : sql<string | null>`NULL`,
                })
                .from(mediaTable)
                .leftJoin(listTable, and(eq(listTable.mediaId, mediaTable.id), eq(listTable.userId, userId)))
                .where(inArray(mediaTable.id, uniqueMediaIds));

            return media.map(({ customCover, customTitle, customReleaseDate, hasListEntry, ...item }) => ({
                ...item,
                name: customTitle ?? item.name,
                imageCover: customCover ?? item.imageCover,
                releaseDate: (hasListEntry && listTable.customReleaseDate) ? customReleaseDate : item.releaseDate,
            }));
        },

        hasUserMedia(userId: number, mediaId: number) {
            const [media, userMedia] = [repository.findById(mediaId),
                repository.findUserMedia(userId, mediaId)];

            return {
                mediaExists: !!media,
                inUserList: !!userMedia,
            };
        },

        searchUserMedia(userId: number, search: string, limit = 20) {
            return listQueries.searchUserListByName(userId, search, limit);
        },

        createContribution(delta: DeltaStats, updateType: UpdateType) {
            return {
                progressGained: Math.max(0, progressFromDelta(delta)),
                redoGained: updateType === "redo" ? Math.max(0, delta.totalRedo ?? 0) : 0,
                hadCompletion: updateType === "status" && (delta.statusCounts?.[Status.COMPLETED] ?? 0) > 0,
            };
        },

        summarize(contributions: Contributions, mediaById: Map<number, Pick<MonthlyActivityMedia, "duration">>) {
            return contributions.reduce((summary, contribution) => {
                const media = mediaById.get(contribution.mediaId);
                if (!media) return summary;

                summary.count += 1;
                summary.progressTotal += contribution.progressGained;
                summary.timeGained += progressToMinutes(contribution.progressGained, media.duration);

                return summary;
            }, { count: 0, timeGained: 0, progressTotal: 0 });
        },
    };
};


type MediaMonthlyActivity = ReturnType<typeof createMediaMonthlyActivity>;
