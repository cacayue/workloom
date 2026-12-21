ALTER TABLE `delegation_history` ADD `parent_attempt_id` text;--> statement-breakpoint
ALTER TABLE `delegation_history` ADD `read_key` text;--> statement-breakpoint
CREATE UNIQUE INDEX `delegation_history_replay` ON `delegation_history` (`delegation_id`,`read_key`);