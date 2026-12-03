CREATE TABLE `book_curation_edit` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`book_id` integer NOT NULL,
	`previous_genres` text,
	`next_genres` text,
	`previous_synopsis` text,
	`next_synopsis` text,
	`synopsis_updated` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	CONSTRAINT `fk_book_curation_edit_book_id_books_id_fk` FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON DELETE CASCADE,
	CONSTRAINT "book_curation_edit_synopsis_updated_check" CHECK("synopsis_updated" IN (0, 1)),
	CONSTRAINT "book_curation_edit_previous_genres_json_check" CHECK("previous_genres" IS NULL OR json_valid("previous_genres")),
	CONSTRAINT "book_curation_edit_next_genres_json_check" CHECK("next_genres" IS NULL OR json_valid("next_genres"))
);
--> statement-breakpoint
CREATE INDEX `ix_book_curation_edit_book_id` ON `book_curation_edit` (`book_id`);--> statement-breakpoint
CREATE INDEX `ix_book_curation_edit_created_at` ON `book_curation_edit` (`created_at`);