-- Drizzle runs inside a transaction; verify references before clearing the deferred DROP violations.
PRAGMA defer_foreign_keys=ON;--> statement-breakpoint
CREATE TABLE `__new_threads` (
	`id` text PRIMARY KEY,
	`project_id` text,
	`worktree_id` text,
	`title` text NOT NULL,
	`settled_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "threads_key_present" CHECK(id IS NOT NULL),
	CONSTRAINT "thread_scope" CHECK(project_id IS NOT NULL OR worktree_id IS NULL)
);
--> statement-breakpoint
INSERT INTO `__new_threads`(`id`, `project_id`, `worktree_id`, `title`, `settled_at`, `created_at`, `updated_at`) SELECT `id`, `project_id`, `worktree_id`, `title`, `settled_at`, `created_at`, `updated_at` FROM `threads`;--> statement-breakpoint
DROP TABLE `threads`;--> statement-breakpoint
ALTER TABLE `__new_threads` RENAME TO `threads`;--> statement-breakpoint
CREATE INDEX `threads_list` ON `threads` (`settled_at`,updated_at DESC,id DESC);
--> statement-breakpoint
CREATE TEMP TABLE thread_launch_integrity (ok INTEGER NOT NULL CHECK (ok = 1));
--> statement-breakpoint
INSERT INTO thread_launch_integrity SELECT NOT EXISTS (SELECT 1 FROM pragma_foreign_key_check)
	AND NOT EXISTS (SELECT 1 FROM threads WHERE title = '')
	AND NOT EXISTS (SELECT 1 FROM thread_events WHERE event_type = 'threadUpdated'
		AND coalesce(json_extract(payload_json, '$.thread.title'), '') = '');
--> statement-breakpoint
DROP TABLE thread_launch_integrity;
--> statement-breakpoint
PRAGMA defer_foreign_keys=OFF;
