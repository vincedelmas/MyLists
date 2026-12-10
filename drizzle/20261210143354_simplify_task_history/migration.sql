PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_task_history` (
	`task_id` text PRIMARY KEY,
	`started_at` text NOT NULL,
	`logs` text NOT NULL,
	CONSTRAINT "task_history_logs_json_check" CHECK(json_valid("logs"))
);
--> statement-breakpoint
INSERT INTO `__new_task_history`(`task_id`, `logs`, `started_at`) SELECT `task_id`, `logs`, `started_at` FROM `task_history`;--> statement-breakpoint
DROP TABLE `task_history`;--> statement-breakpoint
ALTER TABLE `__new_task_history` RENAME TO `task_history`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
DROP INDEX IF EXISTS `ix_task_history_task_id`;--> statement-breakpoint
DROP INDEX IF EXISTS `ix_task_history_status`;--> statement-breakpoint
DROP INDEX IF EXISTS `ix_task_history_user_id`;--> statement-breakpoint
CREATE INDEX `ix_task_history_started_at` ON `task_history` (`started_at`);