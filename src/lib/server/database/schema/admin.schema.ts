import {sql} from "drizzle-orm";
import {MediaType} from "@/lib/utils/enums";
import {TaskResult} from "@/lib/types/tasks.types";
import {user} from "@/lib/server/database/schema/auth.schema";
import {YearRecapReleaseMode} from "@/lib/types/year-recap.types";
import {books} from "@/lib/server/database/schema/media/books.schema";
import {customJson, dateAsString} from "@/lib/server/database/custom-types";
import {check, index, integer, snakeCase, text, uniqueIndex} from "drizzle-orm/sqlite-core";


export const taskHistory = snakeCase.table("task_history", {
    id: integer("id").primaryKey({ autoIncrement: true }).notNull(),
    taskId: text("task_id").notNull(),
    userId: integer("user_id").references(() => user.id, { onDelete: "cascade" }),
    status: text("status").notNull(),
    errorMessage: text("error_message"),
    taskName: text("task_name").notNull(),
    triggeredBy: text("triggered_by").notNull(),
    logs: customJson<TaskResult>("logs").notNull(),
    startedAt: dateAsString("started_at").notNull(),
    finishedAt: dateAsString("finished_at").notNull(),
}, (table) => [
    index("ix_task_history_task_id").on(table.taskId),
    index("ix_task_history_status").on(table.status),
    index("ix_task_history_user_id").on(table.userId),
    check("task_history_logs_json_check", sql`json_valid(${table.logs})`),
]);


export const yearRecapRelease = snakeCase.table("year_recap_release", {
    year: integer("year").primaryKey().notNull(),
    mode: text("mode").$type<YearRecapReleaseMode>().default("automatic").notNull(),
    updatedAt: dateAsString("updated_at").default(sql`(CURRENT_TIMESTAMP)`).notNull(),
}, (table) => [
    check("year_recap_release_mode_check", sql`${table.mode} IN ('automatic', 'enabled', 'disabled')`),
]);


export const inactiveAccountDeletion = snakeCase.table("inactive_account_deletion", {
    id: integer("id").primaryKey({ autoIncrement: true }).notNull(),
    deletedAt: text("deleted_at"),
    userId: integer("user_id").notNull(),
    username: text("username").notNull(),
    resurrectedAt: text("resurrected_at"),
    warningSentAt: text("warning_sent_at"),
    lastEmailError: text("last_email_error"),
    lastSeenAt: text("last_seen_at").notNull(),
    warningTokenHash: text("warning_token_hash"),
    lastEmailAttemptAt: text("last_email_attempt_at"),
    deletionScheduledAt: text("deletion_scheduled_at").notNull(),
    status: text("status").$type<"warned" | "resurrected" | "deleted" | "mail_failed">().notNull(),
    emailRetryCount: integer("email_retry_count").default(0).notNull(),
    createdAt: text("created_at").default(sql`(CURRENT_TIMESTAMP)`).notNull(),
    updatedAt: text("updated_at").default(sql`(CURRENT_TIMESTAMP)`).notNull(),
}, (table) => [
    index("ix_inactive_account_deletion_user_id").on(table.userId),
    index("ix_inactive_account_deletion_status").on(table.status),
    index("ix_inactive_account_deletion_deletion_scheduled_at").on(table.deletionScheduledAt),
    uniqueIndex("ux_inactive_account_deletion_warning_token_hash").on(table.warningTokenHash),
    check("inactive_account_deletion_retry_count_nonnegative_check", sql`${table.emailRetryCount} >= 0`),
]);


export const mediaRefreshLog = snakeCase.table("media_refresh_log", {
    id: integer("id").primaryKey({ autoIncrement: true }).notNull(),
    userId: integer("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    mediaType: text("media_type").$type<MediaType>().notNull(),
    apiId: text("api_id").notNull(),
    refreshedAt: text("refreshed_at").default(sql`(CURRENT_TIMESTAMP)`).notNull(),
}, (table) => [
    index("ix_media_refresh_log_user_id").on(table.userId),
    index("ix_media_refresh_log_refreshed_at").on(table.refreshedAt),
    index("ix_media_refresh_log_media_type").on(table.mediaType),
]);


export const apiCallRollup = snakeCase.table("api_call_rollup", {
    id: integer("id").primaryKey({ autoIncrement: true }).notNull(),
    provider: text("provider").notNull(),
    bucketStartMs: integer("bucket_start_ms").notNull(),
    bucketStart: text("bucket_start").notNull(),
    total: integer("total").notNull(),
    errors: integer("errors").notNull(),
    durationMsTotal: integer("duration_ms_total").notNull(),
    maxSecondBurst: integer("max_second_burst").notNull(),
    statusCounts: customJson<Record<string, number>>("status_counts").notNull(),
}, (table) => [
    index("ix_api_call_rollup_provider").on(table.provider),
    index("ix_api_call_rollup_bucket_start").on(table.bucketStart),
    uniqueIndex("ux_api_call_rollup_bucket_provider").on(table.bucketStartMs, table.provider),
    check("api_call_rollup_counts_nonnegative_check", sql`
        ${table.total} >= 0 AND ${table.errors} >= 0 AND ${table.durationMsTotal} >= 0
        AND ${table.maxSecondBurst} >= 0
    `),
    check("api_call_rollup_errors_not_above_total_check", sql`${table.errors} <= ${table.total}`),
    check("api_call_rollup_status_counts_json_check", sql`json_valid(${table.statusCounts})`),
]);


export type BookCurationSuggestionKind = "book_merge" | "author_merge" | "book_cover";
export type AuthorMergeSuggestionPayload = { targetName: string; sourceNames: string[] };
export type BookMergeSuggestionPayload = { targetBookId: number; sourceBookIds: number[] };
export type BookCoverSuggestionPayload = { bookId: number; imageUrl: string; width?: number; height?: number };
export type BookCurationSuggestionPayload = BookMergeSuggestionPayload | AuthorMergeSuggestionPayload | BookCoverSuggestionPayload;


export const bookCurationSuggestion = snakeCase.table("book_curation_suggestion", {
    id: integer("id").primaryKey({ autoIncrement: true }).notNull(),
    kind: text("kind").$type<BookCurationSuggestionKind>().notNull(),
    dedupeKey: text("dedupe_key").notNull(),
    payload: customJson<BookCurationSuggestionPayload>("payload").notNull(),
    reason: text("reason"),
    status: text("status").$type<"pending" | "dismissed">().default("pending").notNull(),
    createdAt: text("created_at").default(sql`(CURRENT_TIMESTAMP)`).notNull(),
    reviewedAt: text("reviewed_at"),
}, (table) => [
    uniqueIndex("ux_book_curation_suggestion_dedupe_key").on(table.dedupeKey),
    index("ix_book_curation_suggestion_kind_status_created_at").on(table.kind, table.status, table.createdAt),
    check("book_curation_suggestion_kind_check", sql`${table.kind} IN ('book_merge', 'author_merge', 'book_cover')`),
    check("book_curation_suggestion_status_check", sql`${table.status} IN ('pending', 'dismissed')`),
    check("book_curation_suggestion_payload_json_check", sql`json_valid(${table.payload})`),
]);


export const bookCurationReview = snakeCase.table("book_curation_review", {
    bookId: integer("book_id").primaryKey().notNull().references(() => books.id, { onDelete: "cascade" }),
    reviewedAt: text("reviewed_at").default(sql`(CURRENT_TIMESTAMP)`).notNull(),
});


export const bookCurationEdit = snakeCase.table("book_curation_edit", {
    id: integer("id").primaryKey({ autoIncrement: true }).notNull(),
    bookId: integer("book_id").notNull().references(() => books.id, { onDelete: "cascade" }),
    nextSynopsis: text("next_synopsis"),
    previousSynopsis: text("previous_synopsis"),
    nextGenres: customJson<string[] | null>("next_genres"),
    previousGenres: customJson<string[] | null>("previous_genres"),
    createdAt: text("created_at").default(sql`(CURRENT_TIMESTAMP)`).notNull(),
    synopsisUpdated: integer("synopsis_updated", { mode: "boolean" }).default(false).notNull(),
}, (table) => [
    index("ix_book_curation_edit_book_id").on(table.bookId),
    index("ix_book_curation_edit_created_at").on(table.createdAt),
    check("book_curation_edit_synopsis_updated_check", sql`${table.synopsisUpdated} IN (0, 1)`),
    check("book_curation_edit_next_genres_json_check", sql`${table.nextGenres} IS NULL OR json_valid(${table.nextGenres})`),
    check("book_curation_edit_previous_genres_json_check", sql`${table.previousGenres} IS NULL OR json_valid(${table.previousGenres})`),
]);
