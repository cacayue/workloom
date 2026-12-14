ALTER TABLE `delegations` ADD `follow_up_input_id` text REFERENCES thread_inputs(id);--> statement-breakpoint
ALTER TABLE `delegations` ADD `write_scope` text DEFAULT 'read-only' NOT NULL;--> statement-breakpoint
DROP INDEX `delegations_child_thread`;--> statement-breakpoint
CREATE UNIQUE INDEX `delegations_follow_up_input` ON `delegations` (`follow_up_input_id`);--> statement-breakpoint
CREATE INDEX `delegations_child_thread` ON `delegations` (`child_thread_id`);--> statement-breakpoint
PRAGMA user_version = 8;
