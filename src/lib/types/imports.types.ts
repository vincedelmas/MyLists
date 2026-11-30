import {ImportItemStatus, type ImportMediaType} from "@/lib/utils/enums";
import type {importItems} from "@/lib/server/database/schema/imports.schema";


export type ImportParser = (contents: string) => ParsedImport;
export type ParsedImportItem = Omit<typeof importItems.$inferInsert, "jobId">;
export type ImportItemsSelect = Omit<typeof importItems.$inferSelect, "mediaType"> & { mediaType: ImportMediaType };


export interface ParsedImport {
    source: string;
    totalCount: number;
    failedCount: number;
    items: ParsedImportItem[];
}


export interface ImportJobCounterDelta {
    failedCount: number;
    skippedCount: number;
    completedCount: number;
    processedCount: number;
}


export interface MatchedImportItem {
    mediaId: number;
    item: ImportItemsSelect;
}


export interface ExternalResolverResult {
    failed: ImportItemOutcome[];
    matched: MatchedImportItem[];
    skipped: ImportItemOutcome[];
    unresolved: ImportItemsSelect[];
}


export type ImportItemOutcome = {
    itemId: number;
    matchedMediaId: number;
    statusReason?: string | null;
    status: typeof ImportItemStatus.COMPLETED;
} | {
    itemId: number;
    statusReason: string;
    matchedMediaId?: null;
    status: typeof ImportItemStatus.SKIPPED | typeof ImportItemStatus.FAILED;
};
