-- Milestone 1: formats become styles, the seven stages become eight steps,
-- step notes and approvals at stops. Written by hand (renames keep the data);
-- meta/0002_snapshot.json is what drizzle-kit generates for the new schema.
--
-- Stage -> step: images -> assets, audio -> voice, video -> preview (it now
-- needs the Preview stop's approval before the final render). The old
-- approval of a finished video becomes finished_at; the review checklist and
-- the workspace default voice are dropped (a video's own voice, or else its
-- style's default, is used; a workspace default is copied onto its videos).

ALTER TABLE `videos` RENAME COLUMN `format_id` TO `style_id`;--> statement-breakpoint
ALTER TABLE `videos` RENAME COLUMN `format_version` TO `style_version`;--> statement-breakpoint
ALTER TABLE `videos` RENAME COLUMN `stage` TO `step`;--> statement-breakpoint
ALTER TABLE `videos` RENAME COLUMN `stage_status` TO `step_status`;--> statement-breakpoint
ALTER TABLE `videos` RENAME COLUMN `stage_entered_at` TO `step_entered_at`;--> statement-breakpoint
ALTER TABLE `videos` RENAME COLUMN `approved_at` TO `finished_at`;--> statement-breakpoint
ALTER TABLE `videos` ADD `size` text DEFAULT '9:16' NOT NULL;--> statement-breakpoint
ALTER TABLE `videos` ADD `language` text DEFAULT 'en' NOT NULL;--> statement-breakpoint
ALTER TABLE `videos` ADD `pilot` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `videos` ADD `sound` text;--> statement-breakpoint
UPDATE `videos` SET `step` = CASE `step` WHEN 'images' THEN 'assets' WHEN 'audio' THEN 'voice' WHEN 'video' THEN 'preview' ELSE `step` END;--> statement-breakpoint
UPDATE `videos` SET `step_status` = 'todo' WHERE `step` = 'preview';--> statement-breakpoint
UPDATE `videos` SET `finished_at` = NULL WHERE `step` <> 'final';--> statement-breakpoint
UPDATE `videos` SET `finished_at` = `step_entered_at` WHERE `step` = 'final' AND `finished_at` IS NULL;--> statement-breakpoint
UPDATE `videos` SET `voice` = (SELECT `s`.`default_voice` FROM `workspace_settings` `s` WHERE `s`.`workspace_id` = `videos`.`workspace_id`) WHERE `voice` IS NULL;--> statement-breakpoint
DROP INDEX IF EXISTS `videos_ws_stage_idx`;--> statement-breakpoint
CREATE INDEX `videos_ws_step_idx` ON `videos` (`workspace_id`,`step`,`position`);--> statement-breakpoint
ALTER TABLE `videos` DROP COLUMN `approved_by`;--> statement-breakpoint
ALTER TABLE `videos` DROP COLUMN `checklist`;--> statement-breakpoint
ALTER TABLE `video_stages` RENAME TO `video_steps`;--> statement-breakpoint
ALTER TABLE `video_steps` RENAME COLUMN `stage` TO `step`;--> statement-breakpoint
ALTER TABLE `video_steps` ADD `approval_requested_at` integer;--> statement-breakpoint
ALTER TABLE `video_steps` ADD `approval_requested_by` text;--> statement-breakpoint
ALTER TABLE `video_steps` ADD `approval_request_note` text;--> statement-breakpoint
ALTER TABLE `video_steps` ADD `decision` text;--> statement-breakpoint
ALTER TABLE `video_steps` ADD `decided_at` integer;--> statement-breakpoint
ALTER TABLE `video_steps` ADD `decided_by` text;--> statement-breakpoint
ALTER TABLE `video_steps` ADD `decision_note` text;--> statement-breakpoint
ALTER TABLE `video_steps` ADD `approved_hash` text;--> statement-breakpoint
UPDATE `video_steps` SET `step` = CASE `step` WHEN 'images' THEN 'assets' WHEN 'audio' THEN 'voice' WHEN 'video' THEN 'preview' ELSE `step` END;--> statement-breakpoint
DROP INDEX IF EXISTS `video_stages_ws_idx`;--> statement-breakpoint
CREATE INDEX `video_steps_ws_idx` ON `video_steps` (`workspace_id`);--> statement-breakpoint
ALTER TABLE `comments` RENAME COLUMN `stage` TO `step`;--> statement-breakpoint
UPDATE `comments` SET `step` = CASE `step` WHEN 'images' THEN 'assets' WHEN 'audio' THEN 'voice' WHEN 'video' THEN 'preview' ELSE `step` END;--> statement-breakpoint
ALTER TABLE `workspace_settings` RENAME COLUMN `enabled_formats` TO `enabled_styles`;--> statement-breakpoint
ALTER TABLE `workspace_settings` DROP COLUMN `default_voice`;--> statement-breakpoint
CREATE TABLE `step_notes` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`video_id` text NOT NULL,
	`step` text NOT NULL,
	`author_id` text,
	`actor_kind` text NOT NULL,
	`client` text,
	`model` text,
	`summary` text,
	`sources` text,
	`decisions` text,
	`left_out` text,
	`next_step` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `step_notes_video_idx` ON `step_notes` (`workspace_id`,`video_id`,`step`,`created_at`);
