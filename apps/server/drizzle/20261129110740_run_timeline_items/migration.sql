CREATE TABLE `run_timeline_items` (
	`run_id` text NOT NULL,
	`seq` integer NOT NULL,
	`item_kind` text NOT NULL,
	`item_ref_id` text NOT NULL,
	`started_at` text NOT NULL,
	`finished_at` text,
	CONSTRAINT `run_timeline_items_pk` PRIMARY KEY(`run_id`, `seq`),
	CONSTRAINT `fk_run_timeline_items_run_id_runs_id_fk` FOREIGN KEY (`run_id`) REFERENCES `runs`(`id`),
	CONSTRAINT "timeline_item_kind" CHECK(item_kind IN ('reasoning', 'tool_call', 'request', 'assistant_message'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `run_timeline_item_ref` ON `run_timeline_items` (`run_id`,`item_kind`,`item_ref_id`);