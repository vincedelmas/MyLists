ALTER TABLE `import_jobs` ADD `existing_count` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_import_jobs` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`user_id` integer NOT NULL,
	`error` text,
	`source` text NOT NULL,
	`total_count` integer DEFAULT 0 NOT NULL,
	`failed_count` integer DEFAULT 0 NOT NULL,
	`skipped_count` integer DEFAULT 0 NOT NULL,
	`existing_count` integer DEFAULT 0 NOT NULL,
	`completed_count` integer DEFAULT 0 NOT NULL,
	`processed_count` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'parsing' NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`started_at` text,
	`finished_at` text,
	`next_attempt_at` text,
	CONSTRAINT `import_jobs_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE,
	CONSTRAINT "import_jobs_counts_nonnegative_check" CHECK(
        "total_count" >= 0 AND "failed_count" >= 0 AND "skipped_count" >= 0
        AND "existing_count" >= 0 AND "completed_count" >= 0 AND "processed_count" >= 0
    )
);
--> statement-breakpoint
INSERT INTO `__new_import_jobs`(`id`, `user_id`, `error`, `source`, `total_count`, `failed_count`, `skipped_count`, `completed_count`, `processed_count`, `status`, `created_at`, `updated_at`, `started_at`, `finished_at`, `next_attempt_at`) SELECT `id`, `user_id`, `error`, `source`, `total_count`, `failed_count`, `skipped_count`, `completed_count`, `processed_count`, `status`, `created_at`, `updated_at`, `started_at`, `finished_at`, `next_attempt_at` FROM `import_jobs`;--> statement-breakpoint
DROP TABLE `import_jobs`;--> statement-breakpoint
ALTER TABLE `__new_import_jobs` RENAME TO `import_jobs`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `ix_import_jobs_user_created_at` ON `import_jobs` (`user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `ix_import_jobs_status_created_at` ON `import_jobs` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `ix_import_jobs_status_next_attempt_at` ON `import_jobs` (`status`,`next_attempt_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `ux_import_jobs_user_active` ON `import_jobs` (`user_id`) WHERE "import_jobs"."status" IN ('parsing', 'queued', 'processing');