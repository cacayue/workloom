CREATE TABLE `delegation_history` (
	`version` integer DEFAULT 1 NOT NULL,
	`seq` integer PRIMARY KEY AUTOINCREMENT,
	`delegation_id` text NOT NULL,
	`bound_run_id` text,
	`bound_attempt_id` text,
	`kind` text NOT NULL,
	`at` text NOT NULL,
	`parent_run_id` text,
	`input_id` text,
	`claimed_at` text,
	`ended_at` text,
	`reason` text,
	CONSTRAINT `fk_delegation_history_delegation_id_delegations_id_fk` FOREIGN KEY (`delegation_id`) REFERENCES `delegations`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE `delegations` ADD `history_version` integer;--> statement-breakpoint
CREATE INDEX `delegation_history_result` ON `delegation_history` (`delegation_id`,`seq`);--> statement-breakpoint
CREATE INDEX `delegation_history_batch` ON `delegation_history` (`input_id`,`ended_at`);