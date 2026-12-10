import {Status} from "@/lib/utils/enums";
import {getDbClient} from "@/lib/server/database/async-storage";
import {and, asc, count, countDistinct, desc, eq, getTableName, notInArray, sql, type SQL} from "drizzle-orm";
import type {AnySQLiteColumn, AnySQLiteTable} from "drizzle-orm/sqlite-core";
import type {AnyMediaRepositoryDefinition} from "@/lib/media-definitions/base/media.definition.server";
import type {AchievementCalculation, AchievementCalculationRow, AchievementEvaluationScope} from "@/lib/server/domain/achievements/achievement-catalog";


type NamedEntityTable = AnySQLiteTable & {
    mediaId: AnySQLiteColumn<{ data: number }>;
    name: AnySQLiteColumn<{ data: string }>;
};

type TopEntityCountOptions = {
    entityTable: NamedEntityTable;
    distinct?: boolean;
    excludeStatuses?: Status[];
    entityFilter?: { column: AnySQLiteColumn; value: boolean | number | string };
};


export const summarizeLabeledRows = (rows: { userId: number; label: string | null }[]): AchievementCalculationRow[] => {
    const byUser = new Map<number, AchievementCalculationRow>();

    for (const row of rows) {
        const existing = byUser.get(row.userId);
        if (!existing) {
            byUser.set(row.userId, { userId: row.userId, value: 1, label: row.label });
        }
        else {
            existing.value += 1;
            if (!existing.label && row.label) existing.label = row.label;
        }
    }

    return [...byUser.values()];
};


export const memoizeEvaluation = <T>(scope: AchievementEvaluationScope | undefined, key: symbol, compute: () => T): T => {
    if (!scope?.memo) return compute();
    if (scope.memo.has(key)) return scope.memo.get(key) as T;

    const result = compute();
    scope.memo.set(key, result);

    return result;
};


export const pickTopPerUser = (rows: { userId: number; label: string | null; count: number }[]): AchievementCalculationRow[] => {
    const bestByUser = new Map<number, AchievementCalculationRow>();

    for (const row of rows) {
        if (!row.label) continue;

        const current = bestByUser.get(row.userId);
        if (!current || row.count > current.value || (row.count === current.value && row.label < (current.label ?? ""))) {
            bestByUser.set(row.userId, { userId: row.userId, value: row.count, label: row.label });
        }
    }

    return [...bestByUser.values()];
};


export const createAchievementQueries = <T extends AnyMediaRepositoryDefinition>(definition: T) => {
    const { mediaTable, listTable, genreTable } = definition.tables;

    const userFilter = (userId?: number, scope?: AchievementEvaluationScope) => {
        if (userId !== undefined) return eq(listTable.userId, userId);
        const excluded = scope?.excludeUserIds;

        if (excluded && excluded.size > 0 && excluded.size <= 5000) {
            return notInArray(listTable.userId, [...excluded]);
        }

        return undefined;
    };

    const countDistinctEntity = (
        entityTable: NamedEntityTable,
        statusCondition: SQL = eq(listTable.status, Status.COMPLETED),
    ): AchievementCalculation => {
        return (userId, scope) => {
            return getDbClient()
                .select({
                    userId: listTable.userId,
                    value: countDistinct(entityTable.name),
                }).from(listTable)
                .innerJoin(entityTable, eq(listTable.mediaId, entityTable.mediaId))
                .where(and(statusCondition, userFilter(userId, scope)))
                .groupBy(listTable.userId)
                .all();
        };
    };

    const countDistinctGenres = (statusCondition?: SQL): AchievementCalculation =>
        countDistinctEntity(genreTable, statusCondition);

    const sumListColumn = (column: AnySQLiteColumn, extraCondition?: SQL): AchievementCalculation => {
        return (userId, scope) => {
            return getDbClient()
                .select({
                    userId: listTable.userId,
                    value: sql<number>`COALESCE(SUM(${column}), 0)`,
                })
                .from(listTable)
                .where(and(extraCondition, userFilter(userId, scope)))
                .groupBy(listTable.userId)
                .all();
        };
    };

    const firstLabeledMatch = (options: { conditions: SQL[]; orderBy: SQL[] }): AchievementCalculation => {
        return (userId, scope) => {
            const query = getDbClient()
                .select({
                    userId: listTable.userId,
                    label: mediaTable.name,
                })
                .from(listTable)
                .innerJoin(mediaTable, eq(listTable.mediaId, mediaTable.id))
                .where(and(
                    ...options.conditions,
                    userFilter(userId, scope),
                    scope?.mediaId !== undefined ? eq(listTable.mediaId, scope.mediaId) : undefined,
                ))
                .orderBy(...options.orderBy);

            if (userId !== undefined) {
                const match = query.limit(1).get();
                if (match) return [{ userId: match.userId, value: 1, label: match.label }];
                return scope?.mediaId !== undefined ? [{ userId, value: 0, monotonic: true }] : [];
            }

            return summarizeLabeledRows(query.all());
        };
    };

    const topEntityCount = ({
        entityTable,
        distinct = false,
        excludeStatuses,
        entityFilter,
    }: TopEntityCountOptions): AchievementCalculation => {
        const entityTableSql = sql.raw(getTableName(entityTable));
        const listTableSql = sql.raw(getTableName(listTable));
        const rawCountSql = distinct ? sql.raw("COUNT(DISTINCT l.media_id)") : sql.raw("COUNT(l.media_id)");
        const statusCondition = excludeStatuses?.length
            ? notInArray(listTable.status, excludeStatuses)
            : eq(listTable.status, Status.COMPLETED);
        const rawStatusSql = excludeStatuses?.length
            ? sql`l.status NOT IN (${sql.join(excludeStatuses.map((status) => sql`${status}`), sql`, `)})`
            : sql`l.status = ${Status.COMPLETED}`;

        const rawFilterValue = entityFilter
            ? (typeof entityFilter.value === "boolean" ? (entityFilter.value ? 1 : 0) : entityFilter.value)
            : undefined;
        const rawEntityFilter = entityFilter ? sql`AND e.${sql.raw(entityFilter.column.name)} = ${rawFilterValue}` : sql``;
        const rawTargetFilter = entityFilter ? sql`AND target_e.${sql.raw(entityFilter.column.name)} = ${rawFilterValue}` : sql``;
        const entityCondition = entityFilter ? eq(entityFilter.column, entityFilter.value) : undefined;

        return (userId, scope) => {
            if (userId !== undefined && scope?.mediaId !== undefined) {
                const top = getDbClient().get<{ userId: number; label: string; value: number }>(sql`
                    SELECT l.user_id AS userId, e.name AS label, ${rawCountSql} AS value
                    FROM ${entityTableSql} target_e
                    CROSS JOIN ${entityTableSql} e ON e.name = target_e.name ${rawEntityFilter}
                    CROSS JOIN ${listTableSql} l ON l.media_id = e.media_id
                        AND l.user_id = ${userId}
                        AND ${rawStatusSql}
                    WHERE target_e.media_id = ${scope.mediaId} ${rawTargetFilter}
                    GROUP BY l.user_id, e.name
                    ORDER BY value DESC, e.name ASC
                    LIMIT 1
                `);

                return top ? [{ ...top, monotonic: true }] : [{ userId, value: 0, monotonic: true }];
            }

            const countCol = distinct ? countDistinct(listTable.mediaId) : count(listTable.mediaId);
            const base = getDbClient()
                .select({
                    userId: listTable.userId,
                    label: entityTable.name,
                    count: countCol,
                })
                .from(listTable)
                .innerJoin(entityTable, eq(listTable.mediaId, entityTable.mediaId))
                .where(and(statusCondition, entityCondition, userFilter(userId, scope)))
                .groupBy(listTable.userId, entityTable.name);

            if (userId !== undefined) {
                const top = base.orderBy(desc(countCol), asc(entityTable.name)).limit(1).get();
                return top ? [{ userId: top.userId, value: top.count, label: top.label }] : [];
            }

            return pickTopPerUser(base.all());
        };
    };

    return {
        userFilter,
        sumListColumn,
        topEntityCount,
        firstLabeledMatch,
        countDistinctEntity,
        countDistinctGenres,
    };
};
