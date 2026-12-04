CREATE TABLE `library_assets` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`asset_id` text NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`style_id` text NOT NULL,
	`style_version` integer NOT NULL,
	`tags` text DEFAULT '[]' NOT NULL,
	`from_video_id` text,
	`from_asset_id` text,
	`created_by` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE INDEX `library_assets_ws_idx` ON `library_assets` (`workspace_id`,`style_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `library_assets_from_idx` ON `library_assets` (`workspace_id`,`from_asset_id`);--> statement-breakpoint
CREATE TABLE `library_sounds` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`asset_id` text NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`tags` text DEFAULT '[]' NOT NULL,
	`tempo_bpm` integer,
	`license` text,
	`source` text,
	`created_by` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE INDEX `library_sounds_ws_idx` ON `library_sounds` (`workspace_id`,`kind`,`created_at`);--> statement-breakpoint
CREATE INDEX `library_sounds_asset_idx` ON `library_sounds` (`workspace_id`,`asset_id`);