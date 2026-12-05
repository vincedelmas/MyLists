import {Status} from "@/lib/utils/enums";
import {getDbClient} from "@/lib/server/database/async-storage";
import {and, countDistinct, eq, notInArray, SQL} from "drizzle-orm";
import type {AnyMediaRepositoryDefinition} from "@/lib/media-definitions/base/media.definition.server";
import type {AchievementCalculation, AchievementCalculationRow, AchievementEvaluationScope} from "@/lib/server/domain/achievements/achievement-catalog";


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
    const { listTable, genreTable } = definition.tables;

    const userFilter = (userId?: number, scope?: AchievementEvaluationScope) => {
        if (userId !== undefined) return eq(listTable.userId, userId);
        const excluded = scope?.excludeUserIds;

        if (excluded && excluded.size > 0 && excluded.size <= 5000) {
            return notInArray(listTable.userId, [...excluded]);
        }

        return undefined;
    };

    const countDistinctGenres = (statusCondition: SQL = eq(listTable.status, Status.COMPLETED)): AchievementCalculation => {
        return (userId, scope) => {
            return getDbClient()
                .select({
                    userId: listTable.userId,
                    value: countDistinct(genreTable.name),
                }).from(listTable)
                .innerJoin(genreTable, eq(listTable.mediaId, genreTable.mediaId))
                .where(and(statusCondition, userFilter(userId, scope)))
                .groupBy(listTable.userId)
                .all();
        };
    };

    return {
        userFilter,
        countDistinctGenres,
    };
};
