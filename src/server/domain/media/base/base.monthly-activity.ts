import {and, eq, inArray, sql} from "drizzle-orm";
import {DeltaStats} from "@/shared/types/stats.types";
import {Status, UpdateType} from "@/shared/utils/enums";
import {getDbClient} from "@/server/database/async-storage";
import type {MediaReads} from "@/server/domain/media/base/media.reads";
import {getMediaDefinition} from "@/shared/media-definitions/definition.registry";
import {AnyServerMediaDefinition} from "@/server/domain/media/base/media.definition";


type Contributions = {
    mediaId: number;
    progressGained: number
}[];


type CreateMonthlyActivityOptions = {
    definition: AnyServerMediaDefinition;
    reads: Pick<MediaReads, "findById" | "findUserMedia">;
};


export type MonthlyActivityMedia = {
    id: number;
    name: string;
    imageCover: string;
    rating: number | null;
    duration: number | null;
    favorite: boolean | null;
    releaseDate: string | null;
};


export const createMediaMonthlyActivity = ({ definition, reads }: CreateMonthlyActivityOptions) => {
    const mediaType = definition.identity.mediaType;
    const progressDefinition = getMediaDefinition(mediaType).progress;

    const timing = progressDefinition.timing;
    const { expressions } = definition.persistence;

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

        getMediaByIds(mediaIds: number[], userId?: number): MonthlyActivityMedia[] {
            const { listTable, mediaTable } = definition.persistence.tables;

            const uniqueMediaIds = [...new Set(mediaIds)];
            if (uniqueMediaIds.length === 0) return [];

            const duration = expressions.durationColumn ?? sql<null>`NULL`;

            if (!userId) {
                const media = getDbClient()
                    .select({
                        id: mediaTable.id,
                        name: mediaTable.name,
                        imageCover: mediaTable.imageCover,
                        releaseDate: mediaTable.releaseDate,
                        duration,
                    }).from(mediaTable)
                    .where(inArray(mediaTable.id, uniqueMediaIds))
                    .all();

                return media.map(item => ({ ...item, rating: null, favorite: null }));
            }

            const media = getDbClient()
                .select({
                    duration,
                    id: mediaTable.id,
                    rating: listTable.rating,
                    favorite: listTable.favorite,
                    name: expressions.joinedTitle,
                    imageCover: mediaTable.imageCover,
                    customCover: listTable.customCover,
                    releaseDate: expressions.joinedReleaseDate,
                }).from(mediaTable)
                .leftJoin(listTable, and(eq(listTable.mediaId, mediaTable.id), eq(listTable.userId, userId)))
                .where(inArray(mediaTable.id, uniqueMediaIds))
                .all();

            return media.map(({ customCover, ...item }) => ({
                ...item,
                imageCover: customCover ?? item.imageCover,
            }));
        },

        hasUserMedia(userId: number, mediaId: number) {
            return {
                mediaExists: Boolean(reads.findById(mediaId)),
                inUserList: Boolean(reads.findUserMedia(userId, mediaId)),
            };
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
