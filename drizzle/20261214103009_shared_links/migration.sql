CREATE TABLE `shared_links` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`user_id` integer NOT NULL,
	`token` text NOT NULL,
	`target_kind` text NOT NULL,
	`media_type` text,
	`dynamic_list_id` integer,
	`collection_id` integer,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	CONSTRAINT `fk_shared_links_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_shared_links_dynamic_list_id_smart_views_id_fk` FOREIGN KEY (`dynamic_list_id`) REFERENCES `smart_views`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_shared_links_collection_id_collections_id_fk` FOREIGN KEY (`collection_id`) REFERENCES `collections`(`id`) ON DELETE CASCADE,
	CONSTRAINT "shared_links_target_check" CHECK(
        ("target_kind" = 'tracking' AND "media_type" IS NOT NULL AND "dynamic_list_id" IS NULL AND "collection_id" IS NULL)
        OR ("target_kind" = 'dynamic' AND "media_type" IS NULL AND "dynamic_list_id" IS NOT NULL AND "collection_id" IS NULL)
        OR ("target_kind" = 'collection' AND "media_type" IS NULL AND "dynamic_list_id" IS NULL AND "collection_id" IS NOT NULL)
    )
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_shared_links_token` ON `shared_links` (`token`);--> statement-breakpoint
CREATE INDEX `ix_shared_links_user_id` ON `shared_links` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `ux_shared_links_user_media_type` ON `shared_links` (`user_id`,`media_type`) WHERE "shared_links"."target_kind" = 'tracking';--> statement-breakpoint
CREATE UNIQUE INDEX `ux_shared_links_dynamic_list` ON `shared_links` (`dynamic_list_id`) WHERE "shared_links"."target_kind" = 'dynamic';--> statement-breakpoint
CREATE UNIQUE INDEX `ux_shared_links_collection` ON `shared_links` (`collection_id`) WHERE "shared_links"."target_kind" = 'collection';