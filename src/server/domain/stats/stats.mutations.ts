import {and, eq, sql} from "drizzle-orm";
import type {MediaType} from "@/shared/utils/enums";
import {getSqliteClient} from "@/server/database/sqlite";
import type {DeltaStats} from "@/shared/types/stats.types";
import type {UserMediaStats} from "@/shared/types/user-media.types";
import {getDbClient, withTransaction} from "@/server/database/async-storage";
import * as accountMutations from "@/server/domain/account/account.mutations";
import {userMediaSettings, userMediaStatsHistory} from "@/server/database/schema";


export const updateUserMediaListSettings = (
    userId: number,
    payload: Partial<Record<MediaType, boolean>>,
    notifications: Record<MediaType, boolean>,
) => {
    const previousActive = new Set(
        getDbClient()
            .select({ mediaType: userMediaSettings.mediaType })
            .from(userMediaSettings)
            .where(and(eq(userMediaSettings.userId, userId), eq(userMediaSettings.active, true)))
            .all()
            .map((row) => row.mediaType),
    );

    const updateCases = Object.entries(payload).map(([mediaType, active]) => {
        return sql`WHEN ${userMediaSettings.mediaType} = ${mediaType} THEN ${active}`;
    });

    const notificationCases = Object.entries(notifications).map(([mediaType, enabled]) => {
        return sql`WHEN ${userMediaSettings.mediaType} = ${mediaType} THEN ${enabled}`;
    });

    const updates: Partial<Record<"active" | "releaseNotificationsEnabled", ReturnType<typeof sql>>> = {};

    if (updateCases.length > 0) {
        updates.active = sql`
            CASE ${sql.join(updateCases, sql` `)}
            ELSE ${userMediaSettings.active}
            END`;
    }

    if (notificationCases.length > 0) {
        updates.releaseNotificationsEnabled = sql`
            CASE ${sql.join(notificationCases, sql` `)}
            ELSE ${userMediaSettings.releaseNotificationsEnabled}
            END`;
    }

    if (Object.keys(updates).length > 0) {
        getDbClient()
            .update(userMediaSettings)
            .set(updates)
            .where(eq(userMediaSettings.userId, userId))
            .run();
    }

    const enabledMediaTypes: MediaType[] = [];
    const disabledMediaTypes: MediaType[] = [];

    for (const [mediaType, enabled] of Object.entries(payload) as Array<[MediaType, boolean | undefined]>) {
        if (enabled === true && !previousActive.has(mediaType)) enabledMediaTypes.push(mediaType);
        else if (enabled === false && previousActive.has(mediaType)) disabledMediaTypes.push(mediaType);
    }

    return { enabledMediaTypes, disabledMediaTypes };
};


export const updateUserAndMediaListSettings = (
    userId: number,
    userSettings: accountMutations.UserSettingsUpdate,
    mediaListPayload: Partial<Record<MediaType, boolean>>,
    notifications: Record<MediaType, boolean>,
) => {
    return withTransaction(() => {
        accountMutations.updateUserSettings(userId, userSettings);
        return updateUserMediaListSettings(userId, mediaListPayload, notifications);
    });
};


export const updateUserPreComputedStatsWithDelta = (userId: number, mediaType: MediaType, mediaId: number, delta: DeltaStats) => {
    type UserMediaSettingsUpdate = Partial<{
        [K in keyof typeof userMediaSettings]: (typeof userMediaSettings)[K] | ReturnType<typeof sql>;
    }>;

    const setUpdates: UserMediaSettingsUpdate = {};

    const numericFields: (keyof DeltaStats)[] = [
        "timeSpent", "totalEntries", "totalRedo", "entriesRated",
        "sumEntriesRated", "entriesCommented", "entriesFavorites", "totalSpecific",
    ];

    for (const field of numericFields) {
        const deltaValue = delta[field];
        if (deltaValue !== undefined && deltaValue !== 0) {
            setUpdates[field] = field === "sumEntriesRated"
                ? sql`ROUND(${userMediaSettings.sumEntriesRated} + ${deltaValue}, 10)`
                : sql`${userMediaSettings[field]} + ${deltaValue}`;
        }
    }

    if (delta.timeSpent !== undefined && delta.timeSpent < 0) {
        // Maintenance recalculates cached time for all media types
        setUpdates.timeSpent = sql`MAX(0, ${userMediaSettings.timeSpent} + ${delta.timeSpent})`;
    }

    const statusChanges = Object.entries(delta.statusCounts ?? {}).filter(([, change]) => change !== 0);
    if (statusChanges.length > 0) {
        let jsonUpdateSql = sql`${userMediaSettings.statusCounts}`;
        for (const [status, change] of statusChanges) {
            jsonUpdateSql = sql`json_set(
                COALESCE(${jsonUpdateSql}, '{}'),
                '$.${sql.raw(status)}',
                COALESCE(json_extract(COALESCE(${jsonUpdateSql}, '{}'), '$.${sql.raw(status)}'), 0) + ${change}
            )`;
        }
        setUpdates.statusCounts = jsonUpdateSql;
    }

    if (Object.keys(setUpdates).length === 0) {
        return;
    }

    const [lastUpdate] = getDbClient()
        .update(userMediaSettings)
        .set(setUpdates)
        .where(and(eq(userMediaSettings.userId, userId), eq(userMediaSettings.mediaType, mediaType)))
        .returning()
        .all();

    if (lastUpdate) {
        const { id: _id, ...updateSnapshot } = lastUpdate;
        getDbClient()
            .insert(userMediaStatsHistory)
            .values({
                mediaId,
                ...updateSnapshot,
            })
            .run();
    }
};


export const updateAllUsersPreComputedStats = (mediaType: MediaType, userStats: UserMediaStats[]) => {
    if (userStats.length === 0) return;

    const sqlite = getSqliteClient(getDbClient());
    const stmt = sqlite.prepare(`
        UPDATE user_media_settings
        SET time_spent = ?,
            total_entries = ?,
            total_redo = ?,
            entries_rated = ?,
            sum_entries_rated = ?,
            entries_commented = ?,
            entries_favorites = ?,
            total_specific = ?,
            status_counts = ?
        WHERE user_id = ? AND media_type = ?
          AND (
            time_spent IS NOT ?
            OR total_entries IS NOT ?
            OR total_redo IS NOT ?
            OR entries_rated IS NOT ?
            OR sum_entries_rated IS NOT ?
            OR entries_commented IS NOT ?
            OR entries_favorites IS NOT ?
            OR total_specific IS NOT ?
            OR status_counts IS NOT ?
          )
    `);

    try {
        for (let i = 0; i < userStats.length; i++) {
            const s = userStats[i]!;
            const statusCountsJson = JSON.stringify(s.statusCounts);
            stmt.run(
                s.timeSpent,
                s.totalEntries,
                s.totalRedo,
                s.entriesRated,
                s.sumEntriesRated,
                s.entriesCommented,
                s.entriesFavorites,
                s.totalSpecific,
                statusCountsJson,
                s.userId,
                mediaType,
                s.timeSpent,
                s.totalEntries,
                s.totalRedo,
                s.entriesRated,
                s.sumEntriesRated,
                s.entriesCommented,
                s.entriesFavorites,
                s.totalSpecific,
                statusCountsJson,
            );
        }
    }
    finally {
        stmt.finalize();
    }
};


export const recomputeUsersMediaStats = (mediaType: MediaType, computeStats: () => UserMediaStats[]) => {
    withTransaction(() => {
        updateAllUsersPreComputedStats(mediaType, computeStats());
    });
};
