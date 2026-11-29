-- Drizzle runs inside a transaction; verify references before clearing the deferred DROP violations.
PRAGMA defer_foreign_keys=ON;--> statement-breakpoint
CREATE TABLE `__new_runs` (
	`id` text PRIMARY KEY,
	`thread_id` text NOT NULL,
	`status` text NOT NULL,
	`first_context_json` text NOT NULL,
	`created_at` text NOT NULL,
	`started_at` text,
	`finished_at` text,
	`result_json` text,
	`error_code` text,
	`error_message` text,
	CONSTRAINT `fk_runs_thread_id_threads_id_fk` FOREIGN KEY (`thread_id`) REFERENCES `threads`(`id`),
	CONSTRAINT "runs_key_present" CHECK(id IS NOT NULL),
	CONSTRAINT "run_status" CHECK(status IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
	CONSTRAINT "run_started" CHECK((status = 'queued' AND started_at IS NULL) OR (status IN ('running', 'succeeded') AND started_at IS NOT NULL) OR status IN ('failed', 'cancelled')),
	CONSTRAINT "run_finished" CHECK((status IN ('queued', 'running')) = (finished_at IS NULL)),
	CONSTRAINT "run_result" CHECK(result_json IS NULL OR status = 'succeeded'),
	CONSTRAINT "run_error" CHECK((status = 'failed' AND error_message IS NOT NULL) OR (status != 'failed' AND error_code IS NULL AND error_message IS NULL))
);
--> statement-breakpoint
INSERT INTO `__new_runs`(`id`, `thread_id`, `status`, `first_context_json`, `created_at`, `started_at`, `finished_at`, `result_json`, `error_code`, `error_message`) SELECT `id`, `thread_id`, `status`, `first_context_json`, `created_at`, `started_at`, `finished_at`, `result_json`, `error_code`, `error_message` FROM `runs`;--> statement-breakpoint
DROP TABLE `runs`;--> statement-breakpoint
ALTER TABLE `__new_runs` RENAME TO `runs`;--> statement-breakpoint
CREATE INDEX `runs_thread_created` ON `runs` (`thread_id`,`created_at`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `runs_active_thread` ON `runs` (`thread_id`) WHERE status IN ('queued', 'running');
--> statement-breakpoint
CREATE TEMP TABLE runs_status_invariants_integrity (ok INTEGER NOT NULL CHECK (ok = 1));
--> statement-breakpoint
INSERT INTO runs_status_invariants_integrity SELECT NOT EXISTS (SELECT 1 FROM pragma_foreign_key_check);
--> statement-breakpoint
DROP TABLE runs_status_invariants_integrity;
--> statement-breakpoint
PRAGMA defer_foreign_keys=OFF;