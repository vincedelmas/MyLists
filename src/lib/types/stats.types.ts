import type {Status} from "@/lib/utils/enums";


export type HistogramTailDir = "lower" | "upper";
export type NamedValue = { value: number; name: number | string };


export type DeltaStats = {
    views?: number;
    timeSpent?: number;
    totalRedo?: number;
    totalEntries?: number;
    entriesRated?: number;
    totalSpecific?: number;
    sumEntriesRated?: number;
    entriesCommented?: number;
    entriesFavorites?: number;
    statusCounts?: Partial<Record<Status, number>>;
};


export type HistogramBin = {
    start: number;
    value: number;
    endExclusive: number | null;
};


export type CompactedHistogramBin = {
    bin: HistogramBin;
    sourceBinCount: number;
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
