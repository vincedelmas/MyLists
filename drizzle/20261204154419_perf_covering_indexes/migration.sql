DROP INDEX IF EXISTS `ix_series_list_media_id`;--> statement-breakpoint
DROP INDEX IF EXISTS `ix_series_list_user_media_rated`;--> statement-breakpoint
DROP INDEX IF EXISTS `ix_series_list_media_user_rated`;--> statement-breakpoint
DROP INDEX IF EXISTS `ix_anime_list_media_id`;--> statement-breakpoint
DROP INDEX IF EXISTS `ix_anime_list_user_media_rated`;--> statement-breakpoint
DROP INDEX IF EXISTS `ix_anime_list_media_user_rated`;--> statement-breakpoint
DROP INDEX IF EXISTS `ix_movies_list_media_id`;--> statement-breakpoint
DROP INDEX IF EXISTS `ix_movies_list_user_media_rated`;--> statement-breakpoint
DROP INDEX IF EXISTS `ix_movies_list_media_user_rated`;--> statement-breakpoint
DROP INDEX IF EXISTS `ix_games_list_media_id`;--> statement-breakpoint
DROP INDEX IF EXISTS `ix_games_list_user_media_rated`;--> statement-breakpoint
DROP INDEX IF EXISTS `ix_games_list_media_user_rated`;--> statement-breakpoint
DROP INDEX IF EXISTS `ix_books_list_media_id`;--> statement-breakpoint
DROP INDEX IF EXISTS `ix_books_list_user_media_rated`;--> statement-breakpoint
DROP INDEX IF EXISTS `ix_books_list_media_user_rated`;--> statement-breakpoint
DROP INDEX IF EXISTS `ix_manga_list_media_id`;--> statement-breakpoint
DROP INDEX IF EXISTS `ix_manga_list_user_media_rated`;--> statement-breakpoint
DROP INDEX IF EXISTS `ix_manga_list_media_user_rated`;--> statement-breakpoint
CREATE INDEX `ix_followers_follower_status_followed` ON `followers` (`follower_id`,`status`,`followed_id`);--> statement-breakpoint
CREATE INDEX `ix_user_media_monthly_activity_active_bucket` ON `user_media_monthly_activity` (`month_bucket`,`media_type`,`user_id`,`media_id`,`progress_gained`) WHERE "user_media_monthly_activity"."hidden" = 0 AND "user_media_monthly_activity"."progress_gained" > 0;--> statement-breakpoint
CREATE INDEX `ix_user_media_update_media_type_stats` ON `user_media_update` (`media_type`,`user_id`,`timestamp`,`update_type`,`media_id`);--> statement-breakpoint
CREATE INDEX `ix_series_missing_cover` ON `series` (`name`) WHERE "series"."image_cover" = 'default.jpg';--> statement-breakpoint
CREATE INDEX `ix_series_created_by` ON `series` (`created_by`) WHERE "series"."created_by" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `ix_series_created_by_multi` ON `series` (`created_by`) WHERE instr("series"."created_by", ',') > 0;--> statement-breakpoint
CREATE INDEX `ix_series_list_media_stats` ON `series_list` (`media_id`,`status`,`user_id`,`rating`,`favorite`);--> statement-breakpoint
CREATE INDEX `ix_series_list_user_status` ON `series_list` (`user_id`,`status`,`media_id`);--> statement-breakpoint
CREATE INDEX `ix_series_list_added_at` ON `series_list` (`added_at`);--> statement-breakpoint
CREATE INDEX `ix_series_list_last_updated` ON `series_list` (`last_updated`,`media_id`);--> statement-breakpoint
CREATE INDEX `ix_series_list_user_media_rating` ON `series_list` (`user_id`,`media_id`,`rating`) WHERE "series_list"."rating" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `ix_series_list_media_user_rating` ON `series_list` (`media_id`,`user_id`,`rating`) WHERE "series_list"."rating" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `ix_series_list_seasons_redo_high` ON `series_list_seasons` (`list_id`,`redo`) WHERE "series_list_seasons"."redo" >= 3;--> statement-breakpoint
CREATE INDEX `ix_anime_missing_cover` ON `anime` (`name`) WHERE "anime"."image_cover" = 'default.jpg';--> statement-breakpoint
CREATE INDEX `ix_anime_created_by` ON `anime` (`created_by`) WHERE "anime"."created_by" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `ix_anime_created_by_multi` ON `anime` (`created_by`) WHERE instr("anime"."created_by", ',') > 0;--> statement-breakpoint
CREATE INDEX `ix_anime_list_media_stats` ON `anime_list` (`media_id`,`status`,`user_id`,`rating`,`favorite`);--> statement-breakpoint
CREATE INDEX `ix_anime_list_user_status` ON `anime_list` (`user_id`,`status`,`media_id`);--> statement-breakpoint
CREATE INDEX `ix_anime_list_added_at` ON `anime_list` (`added_at`);--> statement-breakpoint
CREATE INDEX `ix_anime_list_last_updated` ON `anime_list` (`last_updated`,`media_id`);--> statement-breakpoint
CREATE INDEX `ix_anime_list_user_media_rating` ON `anime_list` (`user_id`,`media_id`,`rating`) WHERE "anime_list"."rating" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `ix_anime_list_media_user_rating` ON `anime_list` (`media_id`,`user_id`,`rating`) WHERE "anime_list"."rating" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `ix_anime_list_seasons_redo_high` ON `anime_list_seasons` (`list_id`,`redo`) WHERE "anime_list_seasons"."redo" >= 3;--> statement-breakpoint
CREATE INDEX `ix_movies_missing_cover` ON `movies` (`name`) WHERE "movies"."image_cover" = 'default.jpg';--> statement-breakpoint
CREATE INDEX `ix_movies_director_name` ON `movies` (`director_name`) WHERE "movies"."director_name" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `ix_movies_director_multi` ON `movies` (`director_name`) WHERE instr("movies"."director_name", ',') > 0;--> statement-breakpoint
CREATE INDEX `ix_movies_list_media_stats` ON `movies_list` (`media_id`,`status`,`user_id`,`rating`,`favorite`);--> statement-breakpoint
CREATE INDEX `ix_movies_list_user_status` ON `movies_list` (`user_id`,`status`,`media_id`);--> statement-breakpoint
CREATE INDEX `ix_movies_list_added_at` ON `movies_list` (`added_at`);--> statement-breakpoint
CREATE INDEX `ix_movies_list_last_updated` ON `movies_list` (`last_updated`,`media_id`);--> statement-breakpoint
CREATE INDEX `ix_movies_list_user_media_rating` ON `movies_list` (`user_id`,`media_id`,`rating`) WHERE "movies_list"."rating" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `ix_movies_list_media_user_rating` ON `movies_list` (`media_id`,`user_id`,`rating`) WHERE "movies_list"."rating" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `ix_games_missing_cover` ON `games` (`name`) WHERE "games"."image_cover" = 'default.jpg';--> statement-breakpoint
CREATE INDEX `ix_games_list_media_stats` ON `games_list` (`media_id`,`status`,`user_id`,`rating`,`favorite`);--> statement-breakpoint
CREATE INDEX `ix_games_list_user_status` ON `games_list` (`user_id`,`status`,`media_id`);--> statement-breakpoint
CREATE INDEX `ix_games_list_added_at` ON `games_list` (`added_at`);--> statement-breakpoint
CREATE INDEX `ix_games_list_last_updated` ON `games_list` (`last_updated`,`media_id`);--> statement-breakpoint
CREATE INDEX `ix_games_list_user_media_rating` ON `games_list` (`user_id`,`media_id`,`rating`) WHERE "games_list"."rating" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `ix_games_list_media_user_rating` ON `games_list` (`media_id`,`user_id`,`rating`) WHERE "games_list"."rating" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `ix_books_missing_cover` ON `books` (`name`) WHERE "books"."image_cover" = 'default.jpg';--> statement-breakpoint
CREATE INDEX `ix_books_list_media_stats` ON `books_list` (`media_id`,`status`,`user_id`,`rating`,`favorite`);--> statement-breakpoint
CREATE INDEX `ix_books_list_user_status` ON `books_list` (`user_id`,`status`,`media_id`);--> statement-breakpoint
CREATE INDEX `ix_books_list_added_at` ON `books_list` (`added_at`);--> statement-breakpoint
CREATE INDEX `ix_books_list_last_updated` ON `books_list` (`last_updated`,`media_id`);--> statement-breakpoint
CREATE INDEX `ix_books_list_user_media_rating` ON `books_list` (`user_id`,`media_id`,`rating`) WHERE "books_list"."rating" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `ix_books_list_media_user_rating` ON `books_list` (`media_id`,`user_id`,`rating`) WHERE "books_list"."rating" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `ix_manga_missing_cover` ON `manga` (`name`) WHERE "manga"."image_cover" = 'default.jpg';--> statement-breakpoint
CREATE INDEX `ix_manga_list_media_stats` ON `manga_list` (`media_id`,`status`,`user_id`,`rating`,`favorite`);--> statement-breakpoint
CREATE INDEX `ix_manga_list_user_status` ON `manga_list` (`user_id`,`status`,`media_id`);--> statement-breakpoint
CREATE INDEX `ix_manga_list_added_at` ON `manga_list` (`added_at`);--> statement-breakpoint
CREATE INDEX `ix_manga_list_last_updated` ON `manga_list` (`last_updated`,`media_id`);--> statement-breakpoint
CREATE INDEX `ix_manga_list_user_media_rating` ON `manga_list` (`user_id`,`media_id`,`rating`) WHERE "manga_list"."rating" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `ix_manga_list_media_user_rating` ON `manga_list` (`media_id`,`user_id`,`rating`) WHERE "manga_list"."rating" IS NOT NULL;