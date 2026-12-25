CREATE TABLE `usage_observations` (
	`id` integer PRIMARY KEY,
	`attempt_id` text NOT NULL,
	`session` text NOT NULL,
	`turn` text NOT NULL,
	`at` text NOT NULL,
	`kind` text NOT NULL,
	`counters` text,
	`usage` text NOT NULL,
	CONSTRAINT `fk_usage_observations_attempt_id_attempts_id_fk` FOREIGN KEY (`attempt_id`) REFERENCES `attempts`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `usage_by_attempt` ON `usage_observations` (`attempt_id`,`id`);