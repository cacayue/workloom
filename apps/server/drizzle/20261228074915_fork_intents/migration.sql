CREATE TABLE `fork_intents` (
	`target_id` text PRIMARY KEY,
	`source_id` text NOT NULL,
	`run_id` text NOT NULL,
	`attempt_id` text NOT NULL,
	`instance_id` text NOT NULL,
	`driver` text NOT NULL,
	`provider_thread_id` text NOT NULL,
	`turn_id` text NOT NULL,
	`max_event_row_id` integer NOT NULL,
	`failure` text,
	`native_id` text,
	`recorded_at` text,
	CONSTRAINT `fk_fork_intents_attempt_id_attempts_id_fk` FOREIGN KEY (`attempt_id`) REFERENCES `attempts`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `fork_source` ON `fork_intents` (`source_id`,`run_id`);