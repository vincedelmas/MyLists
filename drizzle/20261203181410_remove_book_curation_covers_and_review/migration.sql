PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_book_curation_suggestion` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`kind` text NOT NULL,
	`dedupe_key` text NOT NULL,
	`payload` text NOT NULL,
	`reason` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`reviewed_at` text,
	CONSTRAINT "book_curation_suggestion_kind_check" CHECK("kind" IN ('book_merge', 'author_merge')),
	CONSTRAINT "book_curation_suggestion_status_check" CHECK("status" IN ('pending', 'dismissed')),
	CONSTRAINT "book_curation_suggestion_payload_json_check" CHECK(json_valid("payload"))
);
--> statement-breakpoint
INSERT INTO `__new_book_curation_suggestion`(`id`, `kind`, `dedupe_key`, `payload`, `reason`, `status`, `created_at`, `reviewed_at`) SELECT `id`, `kind`, `dedupe_key`, `payload`, `reason`, `status`, `created_at`, `reviewed_at` FROM `book_curation_suggestion` WHERE `kind` IN ('book_merge', 'author_merge');--> statement-breakpoint
DROP TABLE `book_curation_suggestion`;--> statement-breakpoint
ALTER TABLE `__new_book_curation_suggestion` RENAME TO `book_curation_suggestion`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `ux_book_curation_suggestion_dedupe_key` ON `book_curation_suggestion` (`dedupe_key`);--> statement-breakpoint
CREATE INDEX `ix_book_curation_suggestion_kind_status_created_at` ON `book_curation_suggestion` (`kind`,`status`,`created_at`);--> statement-breakpoint
DROP TABLE `book_curation_review`;