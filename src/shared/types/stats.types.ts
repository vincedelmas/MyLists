import type {Status} from "@/shared/utils/enums";
import type {UserMediaStats} from "@/shared/types/user-media.types";


export type HistogramTailDir = "lower" | "upper";
export type NamedValue = { value: number; name: number | string };

export type DeltaStats = Partial<Omit<UserMediaStats, "userId" | "statusCounts">> & {
    statusCounts?: Partial<Record<Status, number>>;
};

export type HistogramBin = {
    start: number;
    value: number;
    endExclusive: number | null;
};

export type CompactedHistogramBin = {
    bin: HistogramBin;
    overflow: HistogramTailDir | null;
};

export type TopAffinity = {
    name: string;
    value: string;
    metadata: {
        avgRating: string;
        entriesCount: number;
        favoriteCount: number;
    };
}[];
