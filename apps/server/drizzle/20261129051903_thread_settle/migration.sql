PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_threads` (
	`id` text PRIMARY KEY,
	`project_id` text,
	`worktree_id` text,
	`title` text,
	`settled_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "threads_key_present" CHECK(id IS NOT NULL),
	CONSTRAINT "thread_scope" CHECK(project_id IS NOT NULL OR worktree_id IS NULL)
);
--> statement-breakpoint
INSERT INTO `__new_threads`(`id`, `project_id`, `worktree_id`, `title`, `created_at`, `updated_at`) SELECT `id`, `project_id`, `worktree_id`, `title`, `created_at`, `updated_at` FROM `threads`;--> statement-breakpoint
DROP TABLE `threads`;--> statement-breakpoint
ALTER TABLE `__new_threads` RENAME TO `threads`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `threads_list` ON `threads` (`settled_at`,updated_at DESC,id DESC);