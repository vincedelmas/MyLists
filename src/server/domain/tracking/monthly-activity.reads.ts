import {alias} from "drizzle-orm/sqlite-core";
import {toItemKey} from "@/shared/utils/media/item-key";
import {getDbClient} from "@/server/database/async-storage";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {ActivityKind, MediaType} from "@/shared/utils/enums";
import {resolvePagination} from "@/server/database/pagination";
import {getActivityMonthRange} from "@/shared/utils/media/activity";
import {fillMonthlyActivityTimeline} from "@/server/domain/tracking/activity-timeline";
import {getServerMediaDefinition} from "@/server/media-definitions/definition.registry";
import {user, userMediaMonthlyActivity, userMediaSettings} from "@/server/database/schema";
import {getMediaModule, resolveMonthlyActivityMedia} from "@/server/domain/media/media.registries";
import {getMediaDefinition, type MediaMetadataFilterKey} from "@/shared/media-definitions/definition.registry";
import {and, asc, count, desc, eq, exists, getTableColumns, gt, gte, inArray, isNull, lte, or, SQL, sql, sum} from "drizzle-orm";
import type {
    MonthlyActivityChartDatum,
    MonthlyActivityEditor,
    MonthlyActivityOccurrence,
    PaginatedMonthlyActivityFilter,
} from "@/shared/types/activity.types";
import type {
    ActivitySort,
    MonthlyActivityFilterOptions,
    MonthlyActivityFilterSearch,
    MonthlyActivityFilters,
    MonthlyActivityStatsFilters,
} from "@/shared/schemas/activity.schema";
import {
    collectStaticMediaFilterOptions,
    getMediaCommonFilterConditions,
    getMediaScopedFilterConditions,
    searchMediaMetadataFilterOptions,
} from "@/server/domain/media/base/media-filters.reads";


const BULK_IMPORT_GRACE_MONTHS = 2;
const BULK_IMPORT_ACTIVITY_THRESHOLD = 200;


const activeMediaSettingsJoin = and(
    eq(userMediaSettings.userId, userMediaMonthlyActivity.userId),
    eq(userMediaSettings.mediaType, userMediaMonthlyActivity.mediaType),
    eq(userMediaSettings.active, true),
);


const getYearActivityConditions = (userId: number, year: number): SQL[] => [
    eq(userMediaMonthlyActivity.userId, userId),
    eq(userMediaMonthlyActivity.hidden, false),
    gte(userMediaMonthlyActivity.monthBucket, `${year}-01`),
    lte(userMediaMonthlyActivity.monthBucket, `${year}-12`),
    or(
        gt(userMediaMonthlyActivity.redoGained, 0),
        gt(userMediaMonthlyActivity.progressGained, 0),
        eq(userMediaMonthlyActivity.hadCompletion, true),
    )!,
];


const getFilteredActivityConditions = (userId: number, filters: PaginatedMonthlyActivityFilter) => {
    const conditions: SQL[] = [
        eq(userMediaMonthlyActivity.userId, userId),
        gte(userMediaMonthlyActivity.monthBucket, filters.startMonth),
        lte(userMediaMonthlyActivity.monthBucket, filters.endMonth),
        eq(userMediaMonthlyActivity.hidden, filters.hiddenOnly === true),
    ];

    if (filters.mediaType) {
        conditions.push(eq(userMediaMonthlyActivity.mediaType, filters.mediaType));
    }

    if (filters.activityKind && filters.activityKind !== ActivityKind.ALL) {
        switch (filters.activityKind) {
            case ActivityKind.REDO:
                conditions.push(gt(userMediaMonthlyActivity.redoGained, 0));
                break;
            case ActivityKind.COMPLETED:
                conditions.push(eq(userMediaMonthlyActivity.hadCompletion, true));
                break;
            case ActivityKind.PROGRESSED:
                conditions.push(gt(userMediaMonthlyActivity.progressGained, 0));
                break;
        }
    }

    const mediaTypes = filters.mediaType ? [filters.mediaType] : Object.values(MediaType);
    const perTypeMatches = mediaTypes.map((mediaType) => {
        const definition = getServerMediaDefinition(mediaType).persistence;
        const { mediaTable, listTable } = definition.tables;
        const mediaConditions = [
            ...getMediaCommonFilterConditions(definition, filters, userId),
            ...getMediaScopedFilterConditions(definition, filters.mediaFilters?.[mediaType], userId),
        ];

        if (mediaConditions.length === 0) {
            return { filtered: false, condition: eq(userMediaMonthlyActivity.mediaType, mediaType) };
        }

        return {
            filtered: true,
            condition: and(
                eq(userMediaMonthlyActivity.mediaType, mediaType),
                exists(getDbClient()
                    .select({ id: mediaTable.id })
                    .from(mediaTable)
                    .leftJoin(listTable, and(eq(listTable.mediaId, mediaTable.id), eq(listTable.userId, userId)))
                    .where(and(eq(mediaTable.id, userMediaMonthlyActivity.mediaId), ...mediaConditions))),
            )!,
        };
    });

    if (perTypeMatches.some(entry => entry.filtered)) {
        const typeConditions = perTypeMatches.map(entry => entry.condition);
        conditions.push(typeConditions.length > 1 ? or(...typeConditions)! : typeConditions[0]);
    }

    return conditions;
};


const getActivityMediaIdsSql = (
    userId: number,
    scope: { startMonth: string; endMonth: string; hiddenOnly?: boolean },
    mediaType: MediaType,
) => getDbClient()
    .selectDistinct({ mediaId: userMediaMonthlyActivity.mediaId })
    .from(userMediaMonthlyActivity)
    .innerJoin(userMediaSettings, activeMediaSettingsJoin)
    .where(and(
        eq(userMediaMonthlyActivity.userId, userId),
        eq(userMediaMonthlyActivity.mediaType, mediaType),
        gte(userMediaMonthlyActivity.monthBucket, scope.startMonth),
        lte(userMediaMonthlyActivity.monthBucket, scope.endMonth),
        eq(userMediaMonthlyActivity.hidden, scope.hiddenOnly === true),
    ))
    .getSQL();


const getActivitySort = (sort: ActivitySort, grouped = false): { value: SQL; direction: SQL } => {
    let value: SQL;

    if (sort === "title_asc" || sort === "title_desc") {
        const names = Object.values(MediaType).map(mediaType => {
            const { mediaTable, listTable } = getServerMediaDefinition(mediaType).persistence.tables;

            const mediaNameSubquery = sql`(SELECT ${mediaTable.name}
                FROM ${mediaTable}
                WHERE ${mediaTable.id} = ${userMediaMonthlyActivity.mediaId})`;

            return listTable.customTitle
                ? sql`WHEN ${mediaType}
                    THEN COALESCE((SELECT ${listTable.customTitle}
                        FROM ${listTable}
                        WHERE ${listTable.userId} = ${userMediaMonthlyActivity.userId}
                            AND ${listTable.mediaId} = ${userMediaMonthlyActivity.mediaId}),
                        ${mediaNameSubquery}) COLLATE NOCASE`
                : sql`WHEN ${mediaType}
                    THEN ${mediaNameSubquery} COLLATE NOCASE`;
        });

        value = sql`CASE ${userMediaMonthlyActivity.mediaType} ${sql.join(names, sql` `)} END COLLATE NOCASE`;
    }
    else if (sort === "time_asc" || sort === "time_desc") {
        const progress = grouped ? sum(userMediaMonthlyActivity.progressGained) : userMediaMonthlyActivity.progressGained;

        const minutes = Object.values(MediaType).map(mediaType => {
            let perUnit: SQL;
            const timing = getMediaDefinition(mediaType).progress.timing;

            if (timing.kind === "fixed") {
                perUnit = sql`${timing.minutesPerUnit}`;
            }
            else if (timing.kind === "stored-minutes") {
                perUnit = sql`1`;
            }
            else {
                const { mediaTable } = getServerMediaDefinition(mediaType).persistence.tables;
                const duration = getTableColumns(mediaTable).duration;

                perUnit = sql`COALESCE((SELECT ${duration}
                    FROM ${mediaTable}
                    WHERE ${mediaTable.id} = ${userMediaMonthlyActivity.mediaId}), ${timing.fallbackMinutes})`;
            }

            return sql`WHEN ${mediaType} THEN ${perUnit}`;
        });

        value = sql`${progress} * CASE ${userMediaMonthlyActivity.mediaType} ${sql.join(minutes, sql` `)} END`;
    }
    else {
        value = grouped
            ? sql`MAX(JULIANDAY(${userMediaMonthlyActivity.lastActivityAt}))`
            : sql`JULIANDAY(${userMediaMonthlyActivity.lastActivityAt})`;
    }

    return {
        value,
        direction: sort === "oldest" || sort.endsWith("_asc") ? sql`ASC` : sql`DESC`,
    };
};


const selectDistinctActivityMediaTypes = (conditions: SQL[]) => {
    const rows = getDbClient()
        .selectDistinct({ mediaType: userMediaMonthlyActivity.mediaType })
        .from(userMediaMonthlyActivity)
        .innerJoin(userMediaSettings, activeMediaSettingsJoin)
        .where(and(...conditions))
        .orderBy(asc(userMediaMonthlyActivity.mediaType))
        .all();

    return rows.map((row) => row.mediaType);
};


const getMonthlyMediaTypes = (userId: number, startMonth: string, endMonth: string, hiddenOnly = false) => {
    return selectDistinctActivityMediaTypes([
        eq(userMediaMonthlyActivity.userId, userId),
        gte(userMediaMonthlyActivity.monthBucket, startMonth),
        lte(userMediaMonthlyActivity.monthBucket, endMonth),
        eq(userMediaMonthlyActivity.hidden, hiddenOnly),
    ]);
};


const formatActivityPage = <T>(items: T[], total: number, pagination: { page: number; perPage: number }) => ({
    items,
    total,
    page: pagination.page,
    perPage: pagination.perPage,
    pages: Math.ceil(total / pagination.perPage),
});


const getLikelyBulkImportUserMonths = () => {
    const bulkActivity = alias(userMediaMonthlyActivity, "bulk_activity");

    return getDbClient()
        .select({
            userId: bulkActivity.userId,
            monthBucket: bulkActivity.monthBucket,
        })
        .from(bulkActivity)
        .innerJoin(user, eq(user.id, bulkActivity.userId))
        .where(and(
            eq(bulkActivity.hidden, false),
            gt(bulkActivity.progressGained, 0),
            gte(bulkActivity.monthBucket, sql<string>`strftime('%Y-%m', ${user.createdAt})`),
            sql`${bulkActivity.monthBucket} < strftime('%Y-%m', date(${user.createdAt}, 'start of month', '+' || ${BULK_IMPORT_GRACE_MONTHS} || ' months'))`,
        ))
        .groupBy(bulkActivity.userId, bulkActivity.monthBucket)
        .having(gt(count(), BULK_IMPORT_ACTIVITY_THRESHOLD))
        .as("likely_bulk_months");
};


const getMonthlyStatsContributions = (userId: number, mediaTypes: MediaType[], startMonth: string, endMonth: string) => {
    return getDbClient()
        .select({
            mediaId: userMediaMonthlyActivity.mediaId,
            mediaType: userMediaMonthlyActivity.mediaType,
            progressGained: sql<number>`COALESCE(${sum(userMediaMonthlyActivity.progressGained)}, 0)`.mapWith(Number),
        })
        .from(userMediaMonthlyActivity)
        .innerJoin(userMediaSettings, activeMediaSettingsJoin)
        .where(and(
            eq(userMediaMonthlyActivity.userId, userId),
            gt(userMediaMonthlyActivity.progressGained, 0),
            gte(userMediaMonthlyActivity.monthBucket, startMonth),
            lte(userMediaMonthlyActivity.monthBucket, endMonth),
            inArray(userMediaMonthlyActivity.mediaType, mediaTypes),
            eq(userMediaMonthlyActivity.hidden, false),
        ))
        .groupBy(userMediaMonthlyActivity.mediaType, userMediaMonthlyActivity.mediaId)
        .orderBy(asc(userMediaMonthlyActivity.mediaType), asc(userMediaMonthlyActivity.mediaId))
        .all();
};


const getProgressStatsByMonth = (filters: { userId?: number; mediaType?: MediaType; startMonth: string; endMonth: string; excludeBulkImports?: boolean }) => {
    const conditions: SQL[] = [
        eq(userMediaMonthlyActivity.hidden, false),
        gt(userMediaMonthlyActivity.progressGained, 0),
        lte(userMediaMonthlyActivity.monthBucket, filters.endMonth),
        gte(userMediaMonthlyActivity.monthBucket, filters.startMonth),
        sql`strftime('%Y-%m', ${userMediaMonthlyActivity.monthBucket} || '-01') = ${userMediaMonthlyActivity.monthBucket}`,
    ];

    if (filters.userId) conditions.push(eq(userMediaMonthlyActivity.userId, filters.userId));
    if (filters.mediaType) conditions.push(eq(userMediaMonthlyActivity.mediaType, filters.mediaType));

    const query = getDbClient()
        .select({
            mediaId: userMediaMonthlyActivity.mediaId,
            mediaType: userMediaMonthlyActivity.mediaType,
            monthBucket: userMediaMonthlyActivity.monthBucket,
            progressGained: sql<number>`COALESCE(${sum(userMediaMonthlyActivity.progressGained)}, 0)`.mapWith(Number),
        })
        .from(userMediaMonthlyActivity)
        .innerJoin(userMediaSettings, activeMediaSettingsJoin)
        .$dynamic();

    if (filters.excludeBulkImports) {
        const likelyBulkMonths = getLikelyBulkImportUserMonths();
        query.leftJoin(likelyBulkMonths, and(
            eq(userMediaMonthlyActivity.userId, likelyBulkMonths.userId),
            eq(userMediaMonthlyActivity.monthBucket, likelyBulkMonths.monthBucket),
        ));
        conditions.push(isNull(likelyBulkMonths.userId));
    }

    return query
        .where(and(...conditions))
        .groupBy(userMediaMonthlyActivity.monthBucket, userMediaMonthlyActivity.mediaType, userMediaMonthlyActivity.mediaId)
        .orderBy(asc(userMediaMonthlyActivity.monthBucket), asc(userMediaMonthlyActivity.mediaType))
        .all();
};


export const getCorrectionMonths = (userId: number, mediaType: MediaType, mediaId: number, endMonth: string) => {
    return getDbClient()
        .select({
            id: userMediaMonthlyActivity.id,
            monthBucket: userMediaMonthlyActivity.monthBucket,
            progressGained: userMediaMonthlyActivity.progressGained,
            redoGained: userMediaMonthlyActivity.redoGained,
            hadCompletion: userMediaMonthlyActivity.hadCompletion,
            hidden: userMediaMonthlyActivity.hidden,
        })
        .from(userMediaMonthlyActivity)
        .where(and(
            eq(userMediaMonthlyActivity.userId, userId),
            eq(userMediaMonthlyActivity.mediaId, mediaId),
            eq(userMediaMonthlyActivity.mediaType, mediaType),
            lte(userMediaMonthlyActivity.monthBucket, endMonth),
            or(gt(userMediaMonthlyActivity.progressGained, 0), gt(userMediaMonthlyActivity.redoGained, 0)),
        ))
        .orderBy(desc(userMediaMonthlyActivity.monthBucket))
        .all();
};


export const getYearRecapActivities = (userId: number, year: number, mediaType?: MediaType) => {
    const conditions = getYearActivityConditions(userId, year);
    if (mediaType) conditions.push(eq(userMediaMonthlyActivity.mediaType, mediaType));

    return getDbClient()
        .select({
            mediaId: userMediaMonthlyActivity.mediaId,
            mediaType: userMediaMonthlyActivity.mediaType,
            redoGained: userMediaMonthlyActivity.redoGained,
            monthBucket: userMediaMonthlyActivity.monthBucket,
            hadCompletion: userMediaMonthlyActivity.hadCompletion,
            progressGained: userMediaMonthlyActivity.progressGained,
        })
        .from(userMediaMonthlyActivity)
        .innerJoin(userMediaSettings, activeMediaSettingsJoin)
        .where(and(...conditions))
        .orderBy(asc(userMediaMonthlyActivity.monthBucket), asc(userMediaMonthlyActivity.mediaType))
        .all();
};


export const getYearRecapMediaTypes = (userId: number, year: number) => {
    return selectDistinctActivityMediaTypes(getYearActivityConditions(userId, year));
};


export const getPaginatedMonthlyActivities = (userId: number, filters: PaginatedMonthlyActivityFilter) => {
    const sort = getActivitySort(filters.sorting ?? "latest");

    const conditions = getFilteredActivityConditions(userId, filters);
    const pagination = resolvePagination({ page: filters.page, perPage: filters.perPage, defaultPerPage: 48, maxPerPage: 48 });

    const total = getDbClient()
        .select({ count: count() })
        .from(userMediaMonthlyActivity)
        .innerJoin(userMediaSettings, activeMediaSettingsJoin)
        .where(and(...conditions))
        .get()?.count ?? 0;

    const items = getDbClient()
        .select({ ...getTableColumns(userMediaMonthlyActivity) })
        .from(userMediaMonthlyActivity)
        .innerJoin(userMediaSettings, activeMediaSettingsJoin)
        .where(and(...conditions))
        .orderBy(
            sql`${sort.value} ${sort.direction} NULLS LAST`,
            asc(userMediaMonthlyActivity.mediaType),
            asc(userMediaMonthlyActivity.mediaId),
            asc(userMediaMonthlyActivity.id),
        )
        .limit(pagination.limit)
        .offset(pagination.offset)
        .all();

    return formatActivityPage(items, total, pagination);
};


export const getPaginatedYearlyActivities = (userId: number, filters: PaginatedMonthlyActivityFilter) => {
    const pagination = resolvePagination({ page: filters.page, perPage: filters.perPage, defaultPerPage: 48, maxPerPage: 48 });

    const conditions = getFilteredActivityConditions(userId, filters);
    const sort = getActivitySort(filters.sorting ?? "latest", true);

    const groupedActivities = getDbClient()
        .select({
            mediaId: userMediaMonthlyActivity.mediaId,
            mediaType: userMediaMonthlyActivity.mediaType,
            sortValue: sort.value.as("sort_value"),
        })
        .from(userMediaMonthlyActivity)
        .innerJoin(userMediaSettings, activeMediaSettingsJoin)
        .where(and(...conditions))
        .groupBy(userMediaMonthlyActivity.mediaType, userMediaMonthlyActivity.mediaId)
        .as("grouped_yearly_activity");

    const total = getDbClient()
        .select({ count: count() })
        .from(groupedActivities)
        .get()?.count ?? 0;

    const groups = getDbClient()
        .select()
        .from(groupedActivities)
        .orderBy(
            sql`${groupedActivities.sortValue} ${sort.direction} NULLS LAST`,
            asc(groupedActivities.mediaType),
            asc(groupedActivities.mediaId),
        )
        .limit(pagination.limit)
        .offset(pagination.offset)
        .all();

    if (groups.length === 0) {
        return formatActivityPage([], total, pagination);
    }

    const groupConditions = groups.map((group) => and(
        eq(userMediaMonthlyActivity.mediaId, group.mediaId),
        eq(userMediaMonthlyActivity.mediaType, group.mediaType),
    ));

    const occurrences = getDbClient()
        .select({ ...getTableColumns(userMediaMonthlyActivity) })
        .from(userMediaMonthlyActivity)
        .innerJoin(userMediaSettings, activeMediaSettingsJoin)
        .where(and(...conditions, or(...groupConditions)))
        .orderBy(sql`JULIANDAY(${userMediaMonthlyActivity.lastActivityAt}) DESC`, desc(userMediaMonthlyActivity.id))
        .all();

    const occurrencesByMedia = new Map<string, typeof occurrences>();
    for (const occurrence of occurrences) {
        const key = toItemKey(occurrence);
        const rows = occurrencesByMedia.get(key) ?? [];
        rows.push(occurrence);
        occurrencesByMedia.set(key, rows);
    }

    const items = groups.flatMap((group) => {
        const groupedOccurrences = occurrencesByMedia.get(toItemKey(group)) ?? [];

        const latestOccurrence = groupedOccurrences[0];
        if (!latestOccurrence) return [];

        return [{
            ...latestOccurrence,
            occurrences: groupedOccurrences,
            redoGained: groupedOccurrences.reduce((totalRedo, occurrence) => totalRedo + occurrence.redoGained, 0),
            progressGained: groupedOccurrences.reduce((totalProgress, occurrence) => totalProgress + occurrence.progressGained, 0),
        }];
    });

    return formatActivityPage(items, total, pagination);
};


export const getMonthlyActivityStats = (userId: number, filters: MonthlyActivityStatsFilters) => {
    const range = getActivityMonthRange(filters.year, filters.month, filters.view);
    const mediaTypes = Object.values(MediaType);

    const activities = getMonthlyStatsContributions(userId, mediaTypes, range.startMonth, range.endMonth);
    const mediaDetailsByType = resolveMonthlyActivityMedia(activities);

    const mediaStats = mediaTypes.map((mediaType) => {
        const monthlyActivity = getMediaModule(mediaType).monthlyActivity;
        const contributions = activities.filter((activity) => activity.mediaType === mediaType);

        const mediaById = mediaDetailsByType.get(mediaType) ?? new Map();
        const { count, timeGained, progressTotal } = monthlyActivity.summarize(contributions, mediaById);

        return { mediaType, count, timeGained, progressTotal };
    })
        .filter((stat) => stat.timeGained > 0 || stat.progressTotal > 0)
        .sort((a, b) => b.timeGained - a.timeGained);

    return {
        mediaStats,
        totalTime: mediaStats.reduce((total, stat) => total + stat.timeGained, 0),
    };
};


export const getMonthlyActivity = (userId: number, filters: MonthlyActivityFilters, canViewHidden = false) => {
    if (filters.hiddenOnly && !canViewHidden) {
        throw rpcErrors.BAD_REQUEST({ message: "Hidden activity is only available to the profile owner" });
    }

    const { year, month, view, activeTab, ...filterFields } = filters;
    const range = getActivityMonthRange(year, month, view);

    const availableMediaTypes = getMonthlyMediaTypes(userId, range.startMonth, range.endMonth, filters.hiddenOnly);
    const paginationFilters = {
        ...filterFields,
        ...range,
        perPage: 48,
        mediaType: activeTab === "all" ? undefined : activeTab,
    };
    const result = view === "year"
        ? getPaginatedYearlyActivities(userId, paginationFilters)
        : getPaginatedMonthlyActivities(userId, paginationFilters);

    const mediaDetailsByType = resolveMonthlyActivityMedia(result.items, userId);

    const rows: MonthlyActivityEditor[] = [];
    for (const activity of result.items) {
        const mediaDetails = mediaDetailsByType.get(activity.mediaType)?.get(activity.mediaId);
        if (!mediaDetails) continue;

        const monthlyActivity = getMediaModule(activity.mediaType).monthlyActivity;
        const storedOccurrences = "occurrences" in activity
            ? activity.occurrences as Omit<MonthlyActivityOccurrence, "timeGained">[]
            : undefined;
        const occurrences = storedOccurrences
            ? storedOccurrences.map((occurrence) => ({
                id: occurrence.id,
                hidden: occurrence.hidden,
                monthBucket: occurrence.monthBucket,
                redoGained: occurrence.redoGained,
                hadCompletion: occurrence.hadCompletion,
                lastActivityAt: occurrence.lastActivityAt,
                progressGained: occurrence.progressGained,
                timeGained: monthlyActivity.progressToMinutes(occurrence.progressGained, mediaDetails.duration),
            }))
            : undefined;

        rows.push({
            id: activity.id,
            hidden: activity.hidden,
            mediaId: activity.mediaId,
            mediaName: mediaDetails.name,
            mediaType: activity.mediaType,
            redoGained: activity.redoGained,
            mediaCover: mediaDetails.imageCover,
            hadCompletion: activity.hadCompletion,
            lastActivityAt: activity.lastActivityAt,
            progressGained: activity.progressGained,
            timeGained: monthlyActivity.progressToMinutes(activity.progressGained, mediaDetails.duration),
            occurrences,
        });
    }

    return {
        ...result,
        items: rows,
        mediaTypes: availableMediaTypes,
    };
};


export const getMonthlyActivityFilterOptions = (userId: number, filters: MonthlyActivityFilterOptions, canViewHidden = false) => {
    if (filters.hiddenOnly && !canViewHidden) {
        throw rpcErrors.BAD_REQUEST({ message: "Hidden activity is only available to the profile owner" });
    }

    const range = getActivityMonthRange(filters.year, filters.month, filters.view);
    const mediaTypes = getMonthlyMediaTypes(userId, range.startMonth, range.endMonth, filters.hiddenOnly);
    const scope = { ...range, hiddenOnly: filters.hiddenOnly };

    return collectStaticMediaFilterOptions({
        userId,
        includeActivityYears: false,
        sources: mediaTypes.map(mediaType => ({
            mediaType,
            definition: getServerMediaDefinition(mediaType).persistence,
            mediaIds: getActivityMediaIdsSql(userId, scope, mediaType),
        })),
    });
};


export const searchMonthlyActivityFilters = (userId: number, filters: MonthlyActivityFilterSearch, canViewHidden = false) => {
    if (filters.hiddenOnly && !canViewHidden) {
        throw rpcErrors.BAD_REQUEST({ message: "Hidden activity is only available to the profile owner" });
    }

    const range = getActivityMonthRange(filters.year, filters.month, filters.view);
    const definition = getServerMediaDefinition(filters.mediaType).persistence;
    const mediaIds = getActivityMediaIdsSql(userId, { ...range, hiddenOnly: filters.hiddenOnly }, filters.mediaType);

    return searchMediaMetadataFilterOptions(definition, { mediaIds, userId }, filters.field as MediaMetadataFilterKey, filters.query);
};


export const getActivityStatsByMonth = (filters: { userId?: number; mediaType?: MediaType; startYear?: number; excludeBulkImports?: boolean } = {}) => {
    const now = new Date();
    const currentYear = now.getUTCFullYear();

    const selectedYear = filters.startYear ?? currentYear;
    const mediaTypes = filters.mediaType ? [filters.mediaType] : Object.values(MediaType);

    const endMonth = `${selectedYear}-12`;
    const startMonth = `${selectedYear}-01`;

    const activities = getProgressStatsByMonth({
        endMonth,
        startMonth,
        userId: filters.userId,
        mediaType: filters.mediaType,
        excludeBulkImports: filters.excludeBulkImports,
    });

    const chartMap = new Map<string, MonthlyActivityChartDatum>();
    const mediaDetailsByType = resolveMonthlyActivityMedia(activities);

    for (const activity of activities) {
        const mediaDetails = mediaDetailsByType.get(activity.mediaType)?.get(activity.mediaId);
        if (!mediaDetails) continue;

        const monthData = chartMap.get(activity.monthBucket) ?? {
            total: 0,
            titleCount: 0,
            month: activity.monthBucket,
            ...Object.fromEntries(mediaTypes.map((mediaType) => [mediaType, 0])),
        } as MonthlyActivityChartDatum;

        const monthlyActivity = getMediaModule(activity.mediaType).monthlyActivity;
        const timeGained = monthlyActivity.progressToMinutes(activity.progressGained, mediaDetails.duration) / 60;

        monthData.total += timeGained;
        monthData.titleCount += 1;
        monthData[activity.mediaType] = (monthData[activity.mediaType] ?? 0) + timeGained;

        chartMap.set(activity.monthBucket, monthData);
    }

    const sortedData = [...chartMap.values()].sort((a, b) => a.month.localeCompare(b.month));
    const result = fillMonthlyActivityTimeline({ data: sortedData, endMonth, mediaTypes, startMonth });

    return {
        mediaTypes,
        data: result,
    };
};
