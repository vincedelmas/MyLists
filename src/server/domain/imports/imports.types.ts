import type {importItems, importJobs} from "@/server/database/schema/imports.schema";
import {ImportItemStatus, type ImportMediaType, type MediaType} from "@/shared/utils/enums";


export type ImportParser = (contents: string) => ParsedImport;
export type ParsedImportItem = Omit<typeof importItems.$inferInsert, "jobId">;
export type ImportItemsSelect = Omit<typeof importItems.$inferSelect, "mediaType"> & { mediaType: ImportMediaType };


export type ImportJobCounterDelta = Pick<
    typeof importJobs.$inferSelect,
    "failedCount" | "skippedCount" | "existingCount" | "completedCount" | "processedCount"
>;


export interface ParsedImport {
    source: string;
    totalCount: number;
    failedCount: number;
    items: ParsedImportItem[];
}

export interface MatchedImportItem {
    mediaId: number;
    item: ImportItemsSelect;
}

export type ImportItemOutcome = {
    itemId: number;
    mediaType?: MediaType;
    matchedMediaId: number;
    statusReason?: string | null;
    status: typeof ImportItemStatus.COMPLETED | typeof ImportItemStatus.EXISTING;
} | {
    itemId: number;
    statusReason: string;
    matchedMediaId?: null;
    status: typeof ImportItemStatus.SKIPPED | typeof ImportItemStatus.FAILED;
};
