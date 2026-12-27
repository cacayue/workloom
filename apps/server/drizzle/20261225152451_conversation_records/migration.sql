CREATE TABLE `conversation_deletions` (
	`thread_id` text PRIMARY KEY,
	`state` text NOT NULL,
	`at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `conversation_handoffs` (
	`id` text PRIMARY KEY,
	`source_attempt_id` text NOT NULL,
	`target_attempt_id` text NOT NULL,
	`mode` text NOT NULL,
	`at` text NOT NULL,
	`result` text NOT NULL,
	`failure_reason` text,
	`sources` text NOT NULL,
	`receipts` text NOT NULL,
	CONSTRAINT `fk_conversation_handoffs_source_attempt_id_attempts_id_fk` FOREIGN KEY (`source_attempt_id`) REFERENCES `attempts`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_conversation_handoffs_target_attempt_id_attempts_id_fk` FOREIGN KEY (`target_attempt_id`) REFERENCES `attempts`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `conversation_messages` (
	`order_seq` integer PRIMARY KEY AUTOINCREMENT,
	`id` text NOT NULL UNIQUE,
	`thread_id` text NOT NULL,
	`attempt_id` text NOT NULL,
	`turn` text NOT NULL,
	`native_id` text NOT NULL,
	`kind` text NOT NULL,
	`integrity` text NOT NULL,
	`source` text NOT NULL,
	`version` integer NOT NULL,
	`body` text NOT NULL,
	`started_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `fk_conversation_messages_thread_id_threads_id_fk` FOREIGN KEY (`thread_id`) REFERENCES `threads`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_conversation_messages_attempt_id_attempts_id_fk` FOREIGN KEY (`attempt_id`) REFERENCES `attempts`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE `usage_observations` ADD `source` text;--> statement-breakpoint
ALTER TABLE `usage_observations` ADD `event_id` text;--> statement-breakpoint
ALTER TABLE `usage_observations` ADD `scope` text;--> statement-breakpoint
ALTER TABLE `usage_observations` ADD `actual_model` text;--> statement-breakpoint
ALTER TABLE `usage_observations` ADD `reason` text;--> statement-breakpoint
ALTER TABLE `usage_observations` ADD `baseline` text;--> statement-breakpoint
ALTER TABLE `usage_observations` ADD `last` text;--> statement-breakpoint
CREATE INDEX `conversation_handoff_source` ON `conversation_handoffs` (`source_attempt_id`);--> statement-breakpoint
CREATE INDEX `conversation_handoff_target` ON `conversation_handoffs` (`target_attempt_id`,`at`,`id`);--> statement-breakpoint
CREATE INDEX `conversation_attempt` ON `conversation_messages` (`attempt_id`,`started_at`,`id`);--> statement-breakpoint
CREATE INDEX `conversation_thread` ON `conversation_messages` (`thread_id`,`started_at`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `usage_delivery` ON `usage_observations` (`attempt_id`,`session`,`source`,`event_id`);