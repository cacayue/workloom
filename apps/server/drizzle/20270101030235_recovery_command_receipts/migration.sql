CREATE TABLE `recovery_command_receipts` (
	`scope` text NOT NULL,
	`command_id` text NOT NULL,
	`thread_id` text,
	`payload` text,
	`result` text,
	CONSTRAINT `recovery_command_receipts_pk` PRIMARY KEY(`scope`, `command_id`)
);
--> statement-breakpoint
CREATE INDEX `recovery_command_owner` ON `recovery_command_receipts` (`thread_id`);