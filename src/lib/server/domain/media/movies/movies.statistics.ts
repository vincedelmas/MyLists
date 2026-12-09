import {Status} from "@/lib/utils/enums";
import {getDbClient} from "@/lib/server/database/async-storage";
import {and, eq, isNotNull, ne, sql} from "drizzle-orm";
import {defineMediaStatistics, getMediaStatsUserScope} from "@/lib/server/domain/media/base/base.statistics";
import {MovieServerDefinition, moviesServerDefinition} from "@/lib/media-definitions/movies/movies.definition.server";


export const createMoviesStatistics = (definition: MovieServerDefinition = moviesServerDefinition) => {
    const { mediaTable, listTable } = definition.repository.tables;
    const durationFilters = [ne(listTable.status, Status.PLANNED), isNotNull(mediaTable.duration)];

    const computeBudgetRevenue = async (userId?: number) => {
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
        calculateSpecific: async ({ queries, userId }) => {
            const [budgetRevenue, avgDuration, durationDistrib] = await Promise.all([
                computeBudgetRevenue(userId),
                queries.computeAverage(sql`${mediaTable.duration}`, durationFilters, { userId }),
                queries.computeFixedBucketDistribution({
                    userId,
                    binWidth: 30,
                    extraFilters: durationFilters,
                    bucketExpr: sql<number>`floor(${mediaTable.duration} / 30.0) * 30`,
                }),
            ]);

            return { ...budgetRevenue, avgDuration, durationDistrib };
        },
    });
};


export type MoviesStatistics = ReturnType<typeof createMoviesStatistics>;
