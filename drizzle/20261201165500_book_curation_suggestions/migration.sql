CREATE TABLE `book_curation_suggestion` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`kind` text NOT NULL,
	`dedupe_key` text NOT NULL,
	`payload` text NOT NULL,
	`reason` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`reviewed_at` text,
	CONSTRAINT "book_curation_suggestion_kind_check" CHECK("kind" IN ('book_merge', 'author_merge', 'book_cover')),
	CONSTRAINT "book_curation_suggestion_status_check" CHECK("status" IN ('pending', 'dismissed')),
	CONSTRAINT "book_curation_suggestion_payload_json_check" CHECK(json_valid("payload"))
);
--> statement-breakpoint
ALTER TABLE `book_merge_review` RENAME TO `book_curation_review`;--> statement-breakpoint
DELETE FROM `book_curation_review`;--> statement-breakpoint
DROP INDEX IF EXISTS `ux_book_merge_suggestion_group_key`;--> statement-breakpoint
DROP INDEX IF EXISTS `ix_book_merge_suggestion_status_created_at`;--> statement-breakpoint
DROP INDEX IF EXISTS `ix_book_merge_suggestion_book_book_id`;--> statement-breakpoint
CREATE UNIQUE INDEX `ux_book_curation_suggestion_dedupe_key` ON `book_curation_suggestion` (`dedupe_key`);--> statement-breakpoint
CREATE INDEX `ix_book_curation_suggestion_kind_status_created_at` ON `book_curation_suggestion` (`kind`,`status`,`created_at`);--> statement-breakpoint
INSERT INTO `book_curation_suggestion` (`kind`, `dedupe_key`, `payload`, `reason`, `status`, `created_at`, `reviewed_at`)
SELECT
	'book_merge',
	'book_merge:' || s.`group_key`,
	json_object(
		'targetBookId', s.`target_book_id`,
		'sourceBookIds', COALESCE((
			SELECT json_group_array(b.`book_id`)
			FROM (
				SELECT `book_id`
				FROM `book_merge_suggestion_book`
				WHERE `suggestion_id` = s.`id` AND `book_id` != s.`target_book_id`
				ORDER BY `book_id` ASC
			) AS b
		), json('[]'))
	),
	s.`reason`,
	s.`status`,
	s.`created_at`,
	s.`reviewed_at`
FROM `book_merge_suggestion` AS s
WHERE EXISTS (
	SELECT 1
	FROM `book_merge_suggestion_book` AS b
	WHERE b.`suggestion_id` = s.`id` AND b.`book_id` != s.`target_book_id`
);--> statement-breakpoint
DROP TABLE `book_merge_suggestion_book`;--> statement-breakpoint
DROP TABLE `book_merge_suggestion`;