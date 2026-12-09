import {alias} from "drizzle-orm/sqlite-core";
import {toItemKey} from "@/lib/utils/media/item-key";
import {ActivityKind, MediaType} from "@/lib/utils/enums";
import {getDbClient} from "@/lib/server/database/async-storage";
import {resolvePagination} from "@/lib/server/database/pagination";
import type {ActivitySort, UpdateMonthlyActivity} from "@/lib/schemas";
import {getMediaDefinition, type MediaMetadataFilterKey} from "@/lib/media-definitions/definition.registry";
import {dateFromUTCInput, monthBucketFromDateInput} from "@/lib/utils/formatting/date";
import {getServerMediaDefinition} from "@/lib/media-definitions/definition.registry.server";
import {user, userMediaMonthlyActivity, userMediaSettings} from "@/lib/server/database/schema";
import type {ActivityCorrectionAllocation, LogMonthlyActivity, PaginatedMonthlyActivityFilter} from "@/lib/types/activity.types";
import {and, asc, count, desc, eq, exists, getTableColumns, gt, gte, inArray, isNull, lte, ne, or, SQL, sql, sum} from "drizzle-orm";
import {
    collectStaticMediaFilterOptions,
    getMediaCommonFilterConditions,
    getMediaScopedFilterConditions,
    searchMediaMetadataFilterOptions,
} from "@/lib/server/domain/media/base/media-filters.queries";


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
        if (filters.activityKind === ActivityKind.REDO) {
            conditions.push(gt(userMediaMonthlyActivity.redoGained, 0));
        }
        else if (filters.activityKind === ActivityKind.COMPLETED) {
            conditions.push(eq(userMediaMonthlyActivity.hadCompletion, true));
        }
        else if (filters.activityKind === ActivityKind.PROGRESSED) {
            conditions.push(gt(userMediaMonthlyActivity.progressGained, 0));
        }
    }

    const mediaTypes = filters.mediaType ? [filters.mediaType] : Object.values(MediaType);
    const perTypeMatches = mediaTypes.map((mediaType) => {
        const definition = getServerMediaDefinition(mediaType).repository;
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
            const { mediaTable, listTable } = getServerMediaDefinition(mediaType).repository.tables;
            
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
                const { mediaTable } = getServerMediaDefinition(mediaType).repository.tables;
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


export class MonthlyActivityRepository {
    static getCorrectionMonths(userId: number, mediaType: MediaType, mediaId: number, endMonth: string) {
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
    }

    static applyCorrection(userId: number, changes: ActivityCorrectionAllocation["changes"]) {
        for (const change of changes) {
            const redoGained = change.redoGained - change.redoRemoved;
            const progressGained = change.progressGained - change.progressRemoved;
            const condition = and(eq(userMediaMonthlyActivity.id, change.id), eq(userMediaMonthlyActivity.userId, userId));

            if (progressGained === 0 && redoGained === 0 && !change.hadCompletion) {
                getDbClient()
                    .delete(userMediaMonthlyActivity)
                    .where(condition)
                    .run();
            }
            else {
                getDbClient()
                    .update(userMediaMonthlyActivity)
                    .set({ progressGained, redoGained })
                    .where(condition)
                    .run();
            }
        }
    }

    static addContribution(activity: LogMonthlyActivity) {
        const date = activity.activityDate ? dateFromUTCInput(activity.activityDate) : new Date();

        const { activityDate: _activityDate, ...contribution } = activity;
        const monthBucket = monthBucketFromDateInput(date);
        const newActivity = {
            ...contribution,
            monthBucket,
            lastActivityAt: date.toISOString(),
        };

        if (newActivity.progressGained <= 0 && !newActivity.hadCompletion && newActivity.redoGained <= 0) return;

        getDbClient()
            .insert(userMediaMonthlyActivity)
            .values(newActivity)
            .onConflictDoUpdate({
                target: [
                    userMediaMonthlyActivity.userId,
                    userMediaMonthlyActivity.mediaId,
                    userMediaMonthlyActivity.mediaType,
                    userMediaMonthlyActivity.monthBucket,
                ],
                set: {
                    hidden: sql`${userMediaMonthlyActivity.hidden} AND excluded.hidden`,
                    redoGained: sql`${userMediaMonthlyActivity.redoGained} + excluded.redo_gained`,
                    hadCompletion: sql`${userMediaMonthlyActivity.hadCompletion} OR excluded.had_completion`,
                    progressGained: sql`${userMediaMonthlyActivity.progressGained} + excluded.progress_gained`,
                    lastActivityAt: sql`MAX(${userMediaMonthlyActivity.lastActivityAt}, excluded.last_activity_at)`,
                },
            }).run();
    }

    static async getMonthlyStatsContributions(userId: number, mediaTypes: MediaType[], startMonth: string, endMonth: string) {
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
            .orderBy(asc(userMediaMonthlyActivity.mediaType), asc(userMediaMonthlyActivity.mediaId));
    }

    static async getProgressStatsByMonth(filters: { userId?: number; mediaType?: MediaType; startMonth: string; endMonth: string; excludeBulkImports?: boolean }) {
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
            const likelyBulkMonths = this._likelyBulkImportUserMonths();
            query.leftJoin(likelyBulkMonths, and(
                eq(userMediaMonthlyActivity.userId, likelyBulkMonths.userId),
                eq(userMediaMonthlyActivity.monthBucket, likelyBulkMonths.monthBucket),
            ));
            conditions.push(isNull(likelyBulkMonths.userId));
        }

        return query
            .where(and(...conditions))
            .groupBy(userMediaMonthlyActivity.monthBucket, userMediaMonthlyActivity.mediaType, userMediaMonthlyActivity.mediaId)
            .orderBy(asc(userMediaMonthlyActivity.monthBucket), asc(userMediaMonthlyActivity.mediaType));
    }

    static async getYearRecapActivities(userId: number, year: number, mediaType?: MediaType) {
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
            .orderBy(asc(userMediaMonthlyActivity.monthBucket), asc(userMediaMonthlyActivity.mediaType));
    }

    static async getYearRecapMediaTypes(userId: number, year: number) {
        const rows = await getDbClient()
            .selectDistinct({ mediaType: userMediaMonthlyActivity.mediaType })
            .from(userMediaMonthlyActivity)
            .innerJoin(userMediaSettings, activeMediaSettingsJoin)
            .where(and(...getYearActivityConditions(userId, year)))
            .orderBy(asc(userMediaMonthlyActivity.mediaType));

        return rows.map((row) => row.mediaType);
    }

    static async getMonthlyMediaTypes(userId: number, startMonth: string, endMonth: string, hiddenOnly = false) {
        const rows = await getDbClient()
            .selectDistinct({ mediaType: userMediaMonthlyActivity.mediaType })
            .from(userMediaMonthlyActivity)
            .innerJoin(userMediaSettings, activeMediaSettingsJoin)
            .where(and(
                eq(userMediaMonthlyActivity.userId, userId),
                gte(userMediaMonthlyActivity.monthBucket, startMonth),
                lte(userMediaMonthlyActivity.monthBucket, endMonth),
                eq(userMediaMonthlyActivity.hidden, hiddenOnly),
            ))
            .orderBy(asc(userMediaMonthlyActivity.mediaType));

        return rows.map((row) => row.mediaType);
    }

    static getActivityFilterOptions(
        userId: number,
        mediaTypes: MediaType[],
        scope: { startMonth: string; endMonth: string; hiddenOnly?: boolean },
    ) {
        return collectStaticMediaFilterOptions({
            userId,
            includeActivityYears: false,
            sources: mediaTypes.map(mediaType => ({
                mediaType,
                definition: getServerMediaDefinition(mediaType).repository,
                mediaIds: getActivityMediaIdsSql(userId, scope, mediaType),
            })),
        });
    }

    static searchActivityFilters(
        userId: number,
        scope: { startMonth: string; endMonth: string; hiddenOnly?: boolean },
        mediaType: MediaType,
        field: MediaMetadataFilterKey,
        query: string,
    ) {
        const definition = getServerMediaDefinition(mediaType).repository;
        const mediaIds = getActivityMediaIdsSql(userId, scope, mediaType);
        return searchMediaMetadataFilterOptions(definition, { mediaIds, userId }, field, query);
    }

    static async getPaginatedMonthlyActivities(userId: number, filters: PaginatedMonthlyActivityFilter) {
        const sort = getActivitySort(filters.sort ?? "latest");

        const conditions = getFilteredActivityConditions(userId, filters);
        const pagination = resolvePagination({ page: filters.page, perPage: filters.perPage, defaultPerPage: 48, maxPerPage: 48 });

        const total = getDbClient()
            .select({ count: count() })
            .from(userMediaMonthlyActivity)
            .innerJoin(userMediaSettings, activeMediaSettingsJoin)
            .where(and(...conditions))
            .get()?.count ?? 0;

        const items = await getDbClient()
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
            .offset(pagination.offset);

        return {
            items,
            total,
            page: pagination.page,
            perPage: pagination.perPage,
            pages: Math.ceil(total / pagination.perPage),
        };
    }

    static async getPaginatedYearlyActivities(userId: number, filters: PaginatedMonthlyActivityFilter) {
        const pagination = resolvePagination({
            maxPerPage: 48,
            page: filters.page,
            defaultPerPage: 48,
            perPage: filters.perPage,
        });

        const conditions = getFilteredActivityConditions(userId, filters);
        const sort = getActivitySort(filters.sort ?? "latest", true);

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

        const groups = await getDbClient()
            .select()
            .from(groupedActivities)
            .orderBy(
                sql`${groupedActivities.sortValue} ${sort.direction} NULLS LAST`,
                asc(groupedActivities.mediaType),
                asc(groupedActivities.mediaId),
            )
            .limit(pagination.limit)
            .offset(pagination.offset);

        if (groups.length === 0) {
            return {
                total,
                items: [],
                page: pagination.page,
                perPage: pagination.perPage,
                pages: Math.ceil(total / pagination.perPage),
            };
        }

        const groupConditions = groups.map((group) => and(
            eq(userMediaMonthlyActivity.mediaId, group.mediaId),
            eq(userMediaMonthlyActivity.mediaType, group.mediaType),
        ));

        const occurrences = await getDbClient()
            .select({ ...getTableColumns(userMediaMonthlyActivity) })
            .from(userMediaMonthlyActivity)
            .innerJoin(userMediaSettings, activeMediaSettingsJoin)
            .where(and(...conditions, or(...groupConditions)))
            .orderBy(sql`JULIANDAY(${userMediaMonthlyActivity.lastActivityAt}) DESC`, desc(userMediaMonthlyActivity.id));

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

        return {
            items,
            total,
            page: pagination.page,
            perPage: pagination.perPage,
            pages: Math.ceil(total / pagination.perPage),
        };
    }

    static updateMonthlyActivity(userId: number, activityId: number, payload: UpdateMonthlyActivity) {
        const [existing] = getDbClient()
            .select()
            .from(userMediaMonthlyActivity)
            .where(and(eq(userMediaMonthlyActivity.id, activityId), eq(userMediaMonthlyActivity.userId, userId))).all();

        if (!existing) return null;

        let newMonthBucket = existing.monthBucket;
        if (payload.lastActivityAt) {
            newMonthBucket = monthBucketFromDateInput(payload.lastActivityAt);
        }

        if (newMonthBucket !== existing.monthBucket) {
            const { id: _existingId, ...existingWithoutId } = existing;
            const movedProgressGained = payload.progressGained ?? existing.progressGained;
            const movedRedoGained = payload.redoGained ?? existing.redoGained;
            const movedHadCompletion = payload.hadCompletion ?? existing.hadCompletion;

            const [upserted] = getDbClient()
                .insert(userMediaMonthlyActivity)
                .values({
                    ...existingWithoutId,
                    ...payload,
                    monthBucket: newMonthBucket,
                })
                .onConflictDoUpdate({
                    target: [
                        userMediaMonthlyActivity.userId,
                        userMediaMonthlyActivity.mediaId,
                        userMediaMonthlyActivity.mediaType,
                        userMediaMonthlyActivity.monthBucket,
                    ],
                    set: {
                        lastActivityAt: sql`MAX(${userMediaMonthlyActivity.lastActivityAt}, ${payload.lastActivityAt ?? existing.lastActivityAt})`,
                        hadCompletion: sql`${userMediaMonthlyActivity.hadCompletion} OR ${movedHadCompletion}`,
                        redoGained: sql`${userMediaMonthlyActivity.redoGained} + ${movedRedoGained}`,
                        progressGained: sql`${userMediaMonthlyActivity.progressGained} + ${movedProgressGained}`,
                        hidden: sql`${userMediaMonthlyActivity.hidden} AND ${payload.hidden ?? existing.hidden}`,
                    },
                })
                .returning().all();

            getDbClient()
                .delete(userMediaMonthlyActivity)
                .where(eq(userMediaMonthlyActivity.id, activityId)).run();

            return upserted;
        }

        const [updated] = getDbClient()
            .update(userMediaMonthlyActivity)
            .set(payload)
            .where(and(eq(userMediaMonthlyActivity.id, activityId), eq(userMediaMonthlyActivity.userId, userId)))
            .returning().all();

        return updated;
    }

    static removeFromMonth(userId: number, activityId: number) {
        getDbClient()
            .delete(userMediaMonthlyActivity)
            .where(and(eq(userMediaMonthlyActivity.id, activityId), eq(userMediaMonthlyActivity.userId, userId))).run();
    }

    static bulkHideMonthlyActivity(userId: number, filters: { startDate: string, endDate: string, mediaType?: MediaType }) {
        const conditions = [];
        if (filters.mediaType) conditions.push(eq(userMediaMonthlyActivity.mediaType, filters.mediaType));

        const updated = getDbClient()
            .update(userMediaMonthlyActivity)
            .set({ hidden: true })
            .where(and(
                eq(userMediaMonthlyActivity.userId, userId),
                ne(userMediaMonthlyActivity.hidden, true),
                lte(userMediaMonthlyActivity.lastActivityAt, filters.endDate),
                gte(userMediaMonthlyActivity.lastActivityAt, filters.startDate),
                ...conditions,
            ))
            .returning({ id: userMediaMonthlyActivity.id }).all();

        return { count: updated.length };
    }

    static deleteAssociatedActivities(userId: number, mediaType: MediaType, mediaId: number) {
        getDbClient()
            .delete(userMediaMonthlyActivity)
            .where(and(
                eq(userMediaMonthlyActivity.userId, userId),
                eq(userMediaMonthlyActivity.mediaId, mediaId),
                eq(userMediaMonthlyActivity.mediaType, mediaType),
            )).run();
    }

    private static _likelyBulkImportUserMonths() {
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
    }
}
