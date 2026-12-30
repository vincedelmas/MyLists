import {SQLiteColumn} from "drizzle-orm/sqlite-core";
import {TopAffinity} from "@/shared/types/stats.types";
import {MediaType, Status} from "@/shared/utils/enums";
import {getDbClient} from "@/server/database/async-storage";
import {toHistogramBins} from "@/shared/utils/stats/histogram";
import {mediaTags, userMediaSettings} from "@/server/database/schema";
import {getMediaDefinition} from "@/shared/media-definitions/definition.registry";
import {and, asc, count, desc, eq, gte, inArray, isNotNull, ne, type SQL, sql} from "drizzle-orm";
import {AnyServerMediaDefinition, type TopAffinityDef} from "@/server/domain/media/base/media.definition";


type AffinityResults<TDefinition extends AnyServerMediaDefinition> = {
    [K in keyof TDefinition["statistics"]["affinity"]]: TopAffinity;
};


type DefineMediaStatsOptions<U extends AnyServerMediaDefinition, V extends Record<string, unknown>> = {
    definition: U;
    calculateSpecific: (context: { userId?: number; definition: U; queries: ReturnType<typeof createMediaStatsQueries<U>> }) => V;
};


export const getMediaStatsUserScope = (listUserId: SQLiteColumn, mediaType: MediaType, userId?: number) => {
    if (userId !== undefined) {
        return eq(listUserId, userId);
    }

    return inArray(listUserId,
        getDbClient()
            .select({ userId: userMediaSettings.userId })
            .from(userMediaSettings)
            .where(and(
                eq(userMediaSettings.active, true),
                eq(userMediaSettings.mediaType, mediaType),
            )),
    );
};


const createMediaStatsQueries = <const TDef extends AnyServerMediaDefinition>(definition: TDef) => {
    const baseDefinition: AnyServerMediaDefinition = definition;

    const computeTotalTags = (userId?: number) => {
        const { mediaType } = baseDefinition.identity;
        const forUser = getMediaStatsUserScope(mediaTags.userId, mediaType, userId);

        const result = getDbClient()
            .select({ count: count() })
            .from(mediaTags)
            .where(and(forUser, eq(mediaTags.mediaType, mediaType)))
            .get();

        return result?.count ?? 0;
    };

    const computeAllUsersStats = (userIds?: number[]) => {
        const { mediaType } = baseDefinition.identity;
        const { listTable, mediaTable } = baseDefinition.persistence.tables;
        const { redoColumn } = baseDefinition.persistence.expressions;
        const { timeSpent, totalSpecific, needsMediaJoin } = baseDefinition.statistics.allUsers;

        const expectedStatuses = getMediaDefinition(mediaType).statuses;
        const redoStat = redoColumn ? sql`COALESCE(SUM(${redoColumn}), 0)` : sql`0`;

        const db = getDbClient();

        const aggBuilder = db
            .select({
                userId: listTable.userId,
                totalRedo: redoStat.as("totalRedo"),
                timeSpent: timeSpent.as("timeSpent"),
                totalSpecific: totalSpecific.as("totalSpecific"),
                entriesRated: count(listTable.rating).as("entriesRated"),
                totalEntries: count(listTable.mediaId).as("totalEntries"),
                sumEntriesRated: sql<number>`COALESCE(SUM(${listTable.rating}), 0)`.as("sumEntriesRated"),
                entriesFavorites: sql<number>`
                    COALESCE(SUM(CASE WHEN ${listTable.favorite} = 1 THEN 1 ELSE 0 END), 0)
                `.as("entriesFavorites"),
                entriesCommented: sql<number>`
                    COALESCE(SUM(CASE WHEN LENGTH(TRIM(COALESCE(${listTable.comment}, ''))) > 0 THEN 1 ELSE 0 END), 0)
                `.as("entriesCommented"),
                statusCounts: sql<string>`json_object(${sql.join(expectedStatuses.flatMap(status => [
                    sql`${status}`,
                    sql`COUNT(*) FILTER (WHERE ${listTable.status} = ${status})`,
                ]), sql`, `)})`.as("statusCounts"),
            }).from(listTable)
            .$dynamic();

        if (needsMediaJoin) {
            aggBuilder.leftJoin(mediaTable, eq(listTable.mediaId, mediaTable.id));
        }

        const aggByUser = new Map(
            aggBuilder
                .where(userIds === undefined ? undefined : inArray(listTable.userId, userIds))
                .groupBy(listTable.userId)
                .all()
                .map((row) => [row.userId, row]),
        );

        const settingsUsers = db
            .select({ userId: userMediaSettings.userId })
            .from(userMediaSettings)
            .where(and(
                eq(userMediaSettings.mediaType, mediaType),
                userIds === undefined ? undefined : inArray(userMediaSettings.userId, userIds),
            )).all();

        const makeEmptyStatusCounts = () =>
            Object.fromEntries(expectedStatuses.map((status) => [status, 0])) as Record<Status, number>;

        // Include empty lists so maintenance clears any kept stats
        return settingsUsers.map(({ userId }) => {
            const row = aggByUser.get(userId);

            if (!row) {
                return {
                    userId,
                    timeSpent: 0,
                    totalRedo: 0,
                    totalEntries: 0,
                    entriesRated: 0,
                    totalSpecific: 0,
                    sumEntriesRated: 0,
                    entriesFavorites: 0,
                    entriesCommented: 0,
                    statusCounts: makeEmptyStatusCounts(),
                };
            }

            return {
                userId,
                timeSpent: Number(row.timeSpent) || 0,
                totalRedo: Number(row.totalRedo) || 0,
                totalEntries: Number(row.totalEntries) || 0,
                entriesRated: Number(row.entriesRated) || 0,
                totalSpecific: Number(row.totalSpecific) || 0,
                sumEntriesRated: Number(row.sumEntriesRated) || 0,
                entriesFavorites: Number(row.entriesFavorites) || 0,
                entriesCommented: Number(row.entriesCommented) || 0,
                statusCounts: JSON.parse(String(row.statusCounts)) as Record<Status, number>,
            };
        });
    };

    const computeRatingStats = (userId?: number) => {
        const { listTable } = baseDefinition.persistence.tables;
        const forUser = getMediaStatsUserScope(listTable.userId, baseDefinition.identity.mediaType, userId);

        const rows = getDbClient()
            .select({
                rating: listTable.rating,
                count: count(listTable.rating),
            }).from(listTable)
            .where(and(forUser, isNotNull(listTable.rating)))
            .groupBy(listTable.rating)
            .orderBy(asc(listTable.rating))
            .all();

        const buckets = Array.from({ length: 21 }, (_, index) => {
            return {
                value: 0,
                name: (index * 0.5).toFixed(1),
            };
        });

        for (const row of rows) {
            if (row.rating == null) continue;
            const index = Math.round(Number(row.rating) * 2);
            if (index >= 0 && index < buckets.length) buckets[index].value += row.count;
        }

        return buckets;
    };

    const computeReleaseDateStats = (userId?: number) => {
        const { mediaTable, listTable } = baseDefinition.persistence.tables;
        const forUser = getMediaStatsUserScope(listTable.userId, baseDefinition.identity.mediaType, userId);
        const decadeExpression = sql<number>`(CAST(strftime('%Y', ${mediaTable.releaseDate}) AS INTEGER) / 10) * 10`;

        const rows = getDbClient()
            .select({
                name: decadeExpression,
                value: count(mediaTable.id),
            }).from(mediaTable)
            .innerJoin(listTable, eq(listTable.mediaId, mediaTable.id))
            .where(and(forUser, isNotNull(mediaTable.releaseDate), sql`${mediaTable.releaseDate} GLOB '[12][0-9][0-9][0-9]-*'`))
            .groupBy(decadeExpression)
            .orderBy(asc(decadeExpression))
            .all();

        return toHistogramBins(rows, (start) => start + 10);
    };

    const computeTopGenresStats = (mediaAvgRating: number | null, userId?: number) => {
        const { genreTable, listTable } = baseDefinition.persistence.tables;

        const metricDefinition: TopAffinityDef = {
            metricTable: genreTable,
            metricNameCol: genreTable.name,
            metricIdCol: genreTable.mediaId,
            mediaLinkCol: listTable.mediaId,
            filters: [ne(listTable.status, Status.PLANNED)],
        };

        return computeTopAffinityStats(metricDefinition, mediaAvgRating, userId);
    };

    const computeAffinityStats = (mediaAvgRating: number | null, userId?: number) => {
        const entries = Object.entries(definition.statistics.affinity).map(([name, affinityDefinition]) => {
            return [name, computeTopAffinityStats(affinityDefinition, mediaAvgRating, userId)] as const;
        });

        return Object.fromEntries(entries) as AffinityResults<TDef>;
    };

    const calculateCommonAdvancedStats = (mediaAvgRating: number | null, userId?: number) => {
        const totalTags = computeTotalTags(userId);
        const ratings = computeRatingStats(userId);

        const releaseDates = computeReleaseDateStats(userId);
        const genresStats = computeTopGenresStats(mediaAvgRating, userId);

        return {
            ratings,
            totalTags,
            releaseDates,
            affinityStats: { genresStats },
        };
    };

    const computeTopAffinityStats = (affinityDefinition: TopAffinityDef, mediaAvgRating: number | null, userId?: number): TopAffinity => {
        const { mediaTable, listTable } = baseDefinition.persistence.tables;

        const forUser = getMediaStatsUserScope(listTable.userId, baseDefinition.identity.mediaType, userId);
        const { metricTable, metricIdCol, metricNameCol, mediaLinkCol, filters, limit = 10, minRatingCount = 3 } = affinityDefinition;

        const userAvg = mediaAvgRating ?? 5;
        const isDifferentTable = metricTable !== mediaTable && metricTable !== listTable;

        const entriesCountSql = sql<number>`CAST(COUNT(${metricNameCol}) AS FLOAT)`;
        const avgRatingSql = sql<number>`COALESCE(AVG(${listTable.rating}), ${userAvg})`;
        const favoriteCountSql = sql<number>`CAST(SUM(CASE WHEN ${listTable.favorite} = true THEN 1 ELSE 0 END) AS FLOAT)`;

        const qualityFactor = sql`(${avgRatingSql} / NULLIF(${userAvg}, 0))`;
        const favoriteBoost = sql`(1 + (${favoriteCountSql} / NULLIF(${entriesCountSql}, 0)))`;
        const confidence = sql`LN(${entriesCountSql} + 1) / 3`;
        const affinityExpr = sql<number>`
            10 * (EXP(2 * (${qualityFactor} * ${favoriteBoost} * ${confidence})) - 1) /
                 (EXP(2 * (${qualityFactor} * ${favoriteBoost} * ${confidence})) + 1)
            `;

        const builder = getDbClient()
            .select({
                affinity: affinityExpr,
                avgRating: avgRatingSql,
                entriesCount: entriesCountSql,
                favoriteCount: favoriteCountSql,
                name: sql<string>`${metricNameCol}`,
            })
            .from(listTable)
            .innerJoin(mediaTable, eq(listTable.mediaId, mediaTable.id))
            .$dynamic();

        if (isDifferentTable) {
            builder.innerJoin(metricTable, eq(mediaLinkCol, metricIdCol));
        }

        const results = builder
            .where(and(forUser, isNotNull(metricNameCol), ...filters))
            .groupBy(metricNameCol)
            .having(gte(sql`COUNT(${metricNameCol})`, minRatingCount))
            .orderBy(desc(affinityExpr), asc(metricNameCol))
            .limit(limit)
            .all();

        return results.map((row) => ({
            name: row.name,
            value: Number(row.affinity).toFixed(2),
            metadata: {
                entriesCount: Number(row.entriesCount),
                favoriteCount: Number(row.favoriteCount),
                avgRating: Number(row.avgRating).toFixed(2),
            },
        }));
    };

    const computeAverage = (
        expr: SQL,
        extraFilters: SQL[],
        { joinMedia = true, userId }: { joinMedia?: boolean; userId?: number } = {},
    ) => {
        const { mediaTable, listTable } = baseDefinition.persistence.tables;
        const forUser = getMediaStatsUserScope(listTable.userId, baseDefinition.identity.mediaType, userId);

        const base = getDbClient()
            .select({ average: sql<number | null>`avg(${expr})` })
            .from(listTable);
        const query = joinMedia
            ? base.innerJoin(mediaTable, eq(listTable.mediaId, mediaTable.id))
            : base;

        return query.where(and(forUser, ...extraFilters)).get()?.average ?? null;
    };

    const computeFixedBucketDistribution = ({
                                                bucketExpr,
                                                labelExpr,
                                                binWidth,
                                                extraFilters,
                                                joinMedia = true,
                                                userId,
                                            }: {
        bucketExpr: SQL<number>;
        labelExpr?: SQL;
        binWidth: number;
        extraFilters: SQL[];
        joinMedia?: boolean;
        userId?: number;
    }) => {
        const { mediaTable, listTable } = baseDefinition.persistence.tables;
        const forUser = getMediaStatsUserScope(listTable.userId, baseDefinition.identity.mediaType, userId);

        const base = getDbClient()
            .select({
                value: count(joinMedia ? mediaTable.id : listTable.mediaId),
                name: (labelExpr ?? bucketExpr).mapWith(String),
            })
            .from(listTable);
        const query = joinMedia
            ? base.innerJoin(mediaTable, eq(listTable.mediaId, mediaTable.id))
            : base;

        const rows = query
            .where(and(forUser, ...extraFilters))
            .groupBy(bucketExpr)
            .orderBy(asc(bucketExpr))
            .all();

        return toHistogramBins(rows, (start) => start + binWidth);
    };

    return {
        computeAverage,
        computeTotalTags,
        computeAffinityStats,
        computeAllUsersStats,
        calculateCommonAdvancedStats,
        computeFixedBucketDistribution,
    };
};


export const defineMediaStatistics = <
    const TDefinition extends AnyServerMediaDefinition,
    TSpecificStats extends Record<string, unknown>,
>({ definition, calculateSpecific }: DefineMediaStatsOptions<TDefinition, TSpecificStats>) => {
    const queries = createMediaStatsQueries(definition);

    function calculateAdvancedMediaStats(mediaAvgRating: number | null, userId?: number) {
        const common = queries.calculateCommonAdvancedStats(mediaAvgRating, userId);
        const specific = calculateSpecific({ definition, queries, userId });
        const specificAffinityStats = queries.computeAffinityStats(mediaAvgRating, userId);

        const { affinityStats: commonAffinityStats, ...commonStats } = common;
        const affinityStats: Record<string, TopAffinity> = {
            ...commonAffinityStats,
            ...specificAffinityStats,
        };

        return { ...commonStats, ...specific, affinityStats };
    }

    return {
        calculateAdvancedMediaStats,
        computeTotalTags: queries.computeTotalTags,
        computeAllUsersStats: queries.computeAllUsersStats,
    };
};
