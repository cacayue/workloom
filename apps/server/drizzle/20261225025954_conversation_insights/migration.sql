CREATE TABLE `conversation_insight_gaps` (
	`thread_id` text PRIMARY KEY,
	`loss` integer DEFAULT false NOT NULL,
	`pruned` integer DEFAULT false NOT NULL,
	CONSTRAINT `fk_conversation_insight_gaps_thread_id_threads_id_fk` FOREIGN KEY (`thread_id`) REFERENCES `threads`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `conversation_insight_samples` (
	`seq` integer PRIMARY KEY AUTOINCREMENT,
	`thread_id` text NOT NULL,
	`instance_id` text NOT NULL,
	`source_key` text NOT NULL,
	`generation` text NOT NULL,
	`source_seq` integer NOT NULL,
	`kind` text NOT NULL,
	`received_at` integer NOT NULL,
	`payload` text NOT NULL,
	CONSTRAINT `fk_conversation_insight_samples_thread_id_threads_id_fk` FOREIGN KEY (`thread_id`) REFERENCES `threads`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX `conversation_insight_source` ON `conversation_insight_samples` (`thread_id`,`instance_id`,`source_key`);--> statement-breakpoint
CREATE INDEX `conversation_insight_thread_seq` ON `conversation_insight_samples` (`thread_id`,`seq`);--> statement-breakpoint
CREATE INDEX `conversation_insight_window` ON `conversation_insight_samples` (`thread_id`,`kind`,`seq`);--> statement-breakpoint
CREATE INDEX `conversation_insight_generation` ON `conversation_insight_samples` (`thread_id`,`generation`,`kind`,`source_seq`);--> statement-breakpoint
CREATE INDEX `conversation_insight_retention` ON `conversation_insight_samples` (`received_at`);
