import {createHash} from "node:crypto";
import {and, eq, gte, lte, ne, sql} from "drizzle-orm";
import {MediaType, UpdateType} from "@/shared/utils/enums";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {userMediaMonthlyActivity} from "@/server/database/schema";
import {getMediaModule} from "@/server/domain/media/media.registries";
import {allocateActivityCorrection} from "@/shared/utils/media/activity";
import {getDbClient, withTransaction} from "@/server/database/async-storage";
import * as monthlyActivityReads from "@/server/domain/tracking/monthly-activity.reads";
import type {AddMonthlyActivity, UpdateMonthlyActivity} from "@/shared/schemas/activity.schema";
import {calendarDateRangeToISOString, dateFromUTCInput, monthBucketFromDateInput} from "@/shared/utils/formatting/date";
import type {
    ActivityCorrectionAllocation,
    ActivityCorrectionChoice,
    ActivityCorrectionPreview,
    LogMonthlyActivity,
    LogMonthlyActivityFromDelta,
} from "@/shared/types/activity.types";


const MONTHLY_ACTIVITY_CONFLICT_TARGET = [
    userMediaMonthlyActivity.userId,
    userMediaMonthlyActivity.mediaId,
    userMediaMonthlyActivity.mediaType,
    userMediaMonthlyActivity.monthBucket,
];


export class ActivityCorrectionRequired extends Error {
    constructor(public readonly preview: ActivityCorrectionPreview) {
        super("Review the monthly activity correction before saving.");
    }
}


const applyCorrection = (userId: number, changes: ActivityCorrectionAllocation["changes"]) => {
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
};


export const addContribution = (activity: LogMonthlyActivity) => {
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
            target: MONTHLY_ACTIVITY_CONFLICT_TARGET,
            set: {
                hidden: sql`${userMediaMonthlyActivity.hidden} AND excluded.hidden`,
                redoGained: sql`${userMediaMonthlyActivity.redoGained} + excluded.redo_gained`,
                hadCompletion: sql`${userMediaMonthlyActivity.hadCompletion} OR excluded.had_completion`,
                progressGained: sql`${userMediaMonthlyActivity.progressGained} + excluded.progress_gained`,
                lastActivityAt: sql`MAX(${userMediaMonthlyActivity.lastActivityAt}, excluded.last_activity_at)`,
            },
        })
        .run();
};


export const logActivityFromDelta = ({ userId, mediaType, mediaId, delta, updateType, activityDate }: LogMonthlyActivityFromDelta) => {
    const contribution = getMediaModule(mediaType).monthlyActivity.createContribution(delta, updateType);
    addContribution({ ...contribution, userId, mediaId, mediaType, activityDate });
};


export const correctActivityFromDelta = (
    { userId, mediaType, mediaId, delta, updateType, activityDate }: LogMonthlyActivityFromDelta,
    choice?: ActivityCorrectionChoice,
) => {
    // Status resets change current position without undoing past consumption.
    if (updateType === UpdateType.STATUS) return null;

    const progressRemoved = Math.max(0, -getMediaModule(mediaType).monthlyActivity.progressFromDelta(delta));
    const redoRemoved = updateType === UpdateType.REDO ? Math.max(0, -(delta.totalRedo ?? 0)) : 0;

    if (progressRemoved === 0 && redoRemoved === 0) {
        if (choice) throw rpcErrors.BAD_REQUEST({ message: "Your progress changed while reviewing this correction. Please reload and try again." });
        return null;
    }

    const currentMonth = monthBucketFromDateInput(new Date());
    const activityMonth = activityDate ? monthBucketFromDateInput(activityDate) : currentMonth;
    const months = monthlyActivityReads.getCorrectionMonths(userId, mediaType, mediaId, activityMonth);

    const version = createHash("sha256")
        .update(JSON.stringify({ userId, mediaType, mediaId, activityMonth, progressRemoved, redoRemoved, months }))
        .digest("hex");

    const preview = { version, progressRemoved, redoRemoved, months };

    // Recheck exact preview inside update transaction, including manual edits made meanwhile.
    if (choice && choice.version !== version) {
        throw new ActivityCorrectionRequired(preview);
    }

    if (choice?.startMonth && !months.some(month => month.monthBucket === choice.startMonth)) {
        throw rpcErrors.BAD_REQUEST({ message: "The selected activity month is no longer available." });
    }

    if (choice?.keepHistory) {
        return {
            changes: [],
            keptHistory: true,
            unrecordedRedo: 0,
            unrecordedProgress: 0,
        };
    }

    const allocation = allocateActivityCorrection(preview, choice?.startMonth);
    if (!choice && (allocation.unrecordedProgress > 0 || allocation.unrecordedRedo > 0 || allocation.changes.some(change => change.monthBucket !== currentMonth))) {
        throw new ActivityCorrectionRequired(preview);
    }

    applyCorrection(userId, allocation.changes);

    return { ...allocation, keptHistory: false };
};


export const addMonthlyActivity = (userId: number, payload: AddMonthlyActivity) => {
    return withTransaction(() => {
        const monthlyActivity = getMediaModule(payload.mediaType).monthlyActivity;
        const { mediaExists, inUserList } = monthlyActivity.hasUserMedia(userId, payload.mediaId);

        if (!mediaExists) throw rpcErrors.BAD_REQUEST({ message: "Media not found" });
        if (!inUserList) throw rpcErrors.BAD_REQUEST({ message: "Media not in your list" });

        const { lastActivityAt, ...contribution } = payload;
        addContribution({ ...contribution, userId, activityDate: lastActivityAt });
    });
};


export const updateMonthlyActivity = (userId: number, activityId: number, payload: UpdateMonthlyActivity) => {
    return withTransaction(() => {
        const [existing] = getDbClient()
            .select()
            .from(userMediaMonthlyActivity)
            .where(and(eq(userMediaMonthlyActivity.id, activityId), eq(userMediaMonthlyActivity.userId, userId)))
            .all();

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
                    target: MONTHLY_ACTIVITY_CONFLICT_TARGET,
                    set: {
                        lastActivityAt: sql`MAX(${userMediaMonthlyActivity.lastActivityAt}, ${payload.lastActivityAt ?? existing.lastActivityAt})`,
                        hadCompletion: sql`${userMediaMonthlyActivity.hadCompletion} OR ${movedHadCompletion}`,
                        redoGained: sql`${userMediaMonthlyActivity.redoGained} + ${movedRedoGained}`,
                        progressGained: sql`${userMediaMonthlyActivity.progressGained} + ${movedProgressGained}`,
                        hidden: sql`${userMediaMonthlyActivity.hidden} AND ${payload.hidden ?? existing.hidden}`,
                    },
                })
                .returning()
                .all();

            getDbClient()
                .delete(userMediaMonthlyActivity)
                .where(eq(userMediaMonthlyActivity.id, activityId))
                .run();

            return upserted;
        }

        const [updated] = getDbClient()
            .update(userMediaMonthlyActivity)
            .set(payload)
            .where(and(eq(userMediaMonthlyActivity.id, activityId), eq(userMediaMonthlyActivity.userId, userId)))
            .returning()
            .all();

        return updated;
    });
};


export const removeFromMonth = (userId: number, activityId: number) => {
    return withTransaction(() => {
        getDbClient()
            .delete(userMediaMonthlyActivity)
            .where(and(eq(userMediaMonthlyActivity.id, activityId), eq(userMediaMonthlyActivity.userId, userId)))
            .run();
    });
};


export const bulkHideMonthlyActivity = (userId: number, filters: { startDate: string; endDate: string; mediaType?: MediaType }) => {
    return withTransaction(() => {
        const range = calendarDateRangeToISOString(filters.startDate, filters.endDate);
        if (!range) throw rpcErrors.BAD_REQUEST({ message: "Invalid activity cleanup date range" });

        const conditions = [];
        if (filters.mediaType) conditions.push(eq(userMediaMonthlyActivity.mediaType, filters.mediaType));

        const updated = getDbClient()
            .update(userMediaMonthlyActivity)
            .set({ hidden: true })
            .where(and(
                eq(userMediaMonthlyActivity.userId, userId),
                ne(userMediaMonthlyActivity.hidden, true),
                lte(userMediaMonthlyActivity.lastActivityAt, range.endDate),
                gte(userMediaMonthlyActivity.lastActivityAt, range.startDate),
                ...conditions,
            ))
            .returning({ id: userMediaMonthlyActivity.id })
            .all();

        return { count: updated.length };
    });
};


export const deleteAssociatedActivities = (userId: number, mediaType: MediaType, mediaId: number) => {
    getDbClient()
        .delete(userMediaMonthlyActivity)
        .where(and(
            eq(userMediaMonthlyActivity.userId, userId),
            eq(userMediaMonthlyActivity.mediaId, mediaId),
            eq(userMediaMonthlyActivity.mediaType, mediaType),
        ))
        .run();
};
