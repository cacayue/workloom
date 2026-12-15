CREATE TABLE `agent_presets` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`instance_id` text NOT NULL,
	`model` text NOT NULL,
	`options_json` text,
	`skills_json` text,
	`prompt` text,
	`refs_json` text,
	`project_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "agent_presets_key_present" CHECK(id IS NOT NULL AND length(id) > 0),
	CONSTRAINT "agent_presets_name_nonblank" CHECK(length(trim(name, ' ' || char(9) || char(10) || char(13))) > 0),
	CONSTRAINT "agent_presets_instance_nonblank" CHECK(length(trim(instance_id, ' ' || char(9) || char(10) || char(13))) > 0),
	CONSTRAINT "agent_presets_model_nonblank" CHECK(length(trim(model, ' ' || char(9) || char(10) || char(13))) > 0)
);
--> statement-breakpoint
CREATE TABLE `crews` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`preset_ids_json` text NOT NULL,
	`project_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "crews_key_present" CHECK(id IS NOT NULL AND length(id) > 0),
	CONSTRAINT "crews_name_nonblank" CHECK(length(trim(name, ' ' || char(9) || char(10) || char(13))) > 0)
);
--> statement-breakpoint
CREATE INDEX `agent_presets_project_name` ON `agent_presets` (`project_id`,`name`,`id`);
--> statement-breakpoint
CREATE INDEX `crews_project_name` ON `crews` (`project_id`,`name`,`id`);
--> statement-breakpoint
PRAGMA user_version = 12;
