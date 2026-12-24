import type {DeltaStats} from "@/shared/types/stats.types";
import type {ActivitySort} from "@/shared/schemas/activity.schema";
import type {UpdateUserMedia} from "@/shared/schemas/user-media.schema";
import type {ActivityKind, MediaType, UpdateType} from "@/shared/utils/enums";
import type {HighlightedMediaRef} from "@/shared/schemas/user-settings.schema";
import type {userMediaMonthlyActivity} from "@/server/database/schema/user.schema";
import type {MediaCommonFilters, ScopedMediaFilters} from "@/shared/schemas/media-filters.schema";


export type MonthlyActivityOccurrence = Pick<
    typeof userMediaMonthlyActivity.$inferSelect,
    "id" | "hidden" | "redoGained" | "monthBucket" | "hadCompletion" | "lastActivityAt" | "progressGained"
> & { timeGained: number };

export type MonthlyActivityEditor = Omit<MonthlyActivityOccurrence, "monthBucket"> & {
    mediaId: number;
    mediaName: string;
    mediaCover: string;
    mediaType: MediaType;
    occurrences?: MonthlyActivityOccurrence[];
};

export type ActivityCorrectionPreview = {
    version: string;
    redoRemoved: number;
    progressRemoved: number;
    months: Omit<MonthlyActivityOccurrence, "timeGained" | "lastActivityAt">[];
};

export type ActivityCorrectionChoice = NonNullable<UpdateUserMedia["activityCorrection"]>;

export type ActivityCorrectionAllocation = {
    unrecordedRedo: number;
    unrecordedProgress: number;
    changes: (ActivityCorrectionPreview["months"][number] & { progressRemoved: number; redoRemoved: number })[];
};

export type PaginatedMonthlyActivityFilter = Omit<MediaCommonFilters, "activity"> & {
    page?: number;
    perPage?: number;
    endMonth: string;
    startMonth: string;
    sorting?: ActivitySort;
    hiddenOnly?: boolean;
    mediaType?: MediaType;
    activityKind?: ActivityKind;
    mediaFilters?: ScopedMediaFilters;
};

export type MonthlyActivityMediaRef = HighlightedMediaRef;

export type MonthlyActivityChartDatum = {
    month: string;
    total: number;
    titleCount: number;
} & Partial<Record<MediaType, number>>;

export type LogMonthlyActivityFromDelta = {
    userId: number;
    mediaId: number;
    delta: DeltaStats;
    mediaType: MediaType;
    activityDate?: string;
    updateType: UpdateType;
};

export type LogMonthlyActivity = Pick<MonthlyActivityOccurrence, "redoGained" | "hadCompletion" | "progressGained"> & {
    userId: number;
    mediaId: number;
    hidden?: boolean;
    mediaType: MediaType;
    activityDate?: string;
};
