import {Status} from "@/shared/utils/enums";
import {getDbClient} from "@/server/database/async-storage";
import {and, eq, isNotNull, ne, sql} from "drizzle-orm";
import {defineMediaStatistics, getMediaStatsUserScope} from "@/server/domain/media/base/base.statistics";
import {MovieServerDefinition, moviesServerDefinition} from "@/server/media-definitions/movies.definition";


export const createMoviesStatistics = (definition: MovieServerDefinition = moviesServerDefinition) => {
    const { mediaTable, listTable } = definition.persistence.tables;
    const durationFilters = [ne(listTable.status, Status.PLANNED), isNotNull(mediaTable.duration)];

    const computeBudgetRevenue = (userId?: number) => {
        const forUser = getMediaStatsUserScope(listTable.userId, definition.identity.mediaType, userId);

        const data = getDbClient()
            .select({
                totalBudget: sql<number>`coalesce(sum(${mediaTable.budget}), 0)`.as("total_budget"),
                totalRevenue: sql<number>`coalesce(sum(${mediaTable.revenue}), 0)`.as("total_revenue"),
            })
            .from(mediaTable)
            .innerJoin(listTable, eq(listTable.mediaId, mediaTable.id))
            .where(and(forUser, ne(listTable.status, Status.PLANNED)))
            .get();

        return {
            totalBudget: data?.totalBudget ?? 0,
            totalRevenue: data?.totalRevenue ?? 0,
        };
    };

    return defineMediaStatistics({
        definition,
        calculateSpecific: ({ queries, userId }) => {
            const budgetRevenue = computeBudgetRevenue(userId);
            const avgDuration = queries.computeAverage(sql`${mediaTable.duration}`, durationFilters, { userId });
            const durationDistrib = queries.computeFixedBucketDistribution({
                userId,
                binWidth: 30,
                extraFilters: durationFilters,
                bucketExpr: sql<number>`floor(${mediaTable.duration} / 30.0) * 30`,
            });

            return { ...budgetRevenue, avgDuration, durationDistrib };
        },
    });
};


export type MoviesStatistics = ReturnType<typeof createMoviesStatistics>;
