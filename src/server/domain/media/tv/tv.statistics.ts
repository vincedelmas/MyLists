import {Status} from "@/shared/utils/enums";
import {and, ne, notInArray, sql} from "drizzle-orm";
import {getDbClient} from "@/server/database/async-storage";
import {AnimeServerDefinition, SeriesServerDefinition} from "@/server/media-definitions/tv.definition";
import {defineMediaStatistics, getMediaStatsUserScope} from "@/server/domain/media/base/base.statistics";


type TvDefinition = AnimeServerDefinition | SeriesServerDefinition;


export const createTvStatistics = (definition: TvDefinition) => {
    const { mediaTable, listTable } = definition.repository.tables;
    const durationFilters = [notInArray(listTable.status, [Status.RANDOM, Status.PLANNED])];

    const computeTotalSeasons = async (userId?: number) => {
        const forUser = getMediaStatsUserScope(listTable.userId, definition.identity.mediaType, userId);

        const result = getDbClient()
            .select({
                totalSeasons: sql<number>`coalesce(sum(${listTable.currentSeason}), 0)`,
            })
            .from(listTable)
            .where(and(forUser, ne(listTable.status, Status.PLANNED)))
            .get();

        return result?.totalSeasons ?? 0;
    };

    return defineMediaStatistics({
        definition,
        calculateSpecific: async ({ queries, userId }) => {
            const durationBucket = sql<number>`floor((${mediaTable.duration} * ${mediaTable.totalEpisodes}) / 600.0) * 600`;
            const [totalSeasons, avgDuration, durationDistrib] = await Promise.all([
                computeTotalSeasons(userId),
                queries.computeAverage(sql`${mediaTable.duration} * ${listTable.total}`, durationFilters, { userId }),
                queries.computeFixedBucketDistribution({
                    userId,
                    binWidth: 10,
                    bucketExpr: durationBucket,
                    extraFilters: durationFilters,
                    labelExpr: sql`(${durationBucket}) / 60`,
                }),
            ]);

            return { totalSeasons, avgDuration, durationDistrib };
        },
    });
};


export type TvStatistics = ReturnType<typeof createTvStatistics>;
