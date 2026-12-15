CREATE TABLE `user_media_of_year` (
	`id` integer PRIMARY KEY,
	`user_id` integer NOT NULL,
	`year` integer NOT NULL,
	`media_id` integer NOT NULL,
	`media_type` text NOT NULL,
	`position` integer NOT NULL,
	`is_overall` integer DEFAULT false NOT NULL,
	`blurb` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	CONSTRAINT `fk_user_media_of_year_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE,
	CONSTRAINT "user_media_of_year_position_check" CHECK("position" >= 0 AND "position" < 6),
	CONSTRAINT "user_media_of_year_year_check" CHECK("year" >= 1900)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_user_media_of_year_item` ON `user_media_of_year` (`user_id`,`year`,`media_type`,`media_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `ux_user_media_of_year_overall` ON `user_media_of_year` (`user_id`,`year`) WHERE "user_media_of_year"."is_overall" = 1;--> statement-breakpoint
CREATE INDEX `ix_user_media_of_year_user_year_pos` ON `user_media_of_year` (`user_id`,`year`,`position`);--> statement-breakpoint
CREATE INDEX `ix_user_media_of_year_user_media` ON `user_media_of_year` (`user_id`,`media_type`,`media_id`);