ALTER TABLE `threads` ADD `archived_at` text;--> statement-breakpoint
CREATE INDEX `threads_visible_list` ON `threads` (updated_at DESC,id DESC) WHERE archived_at IS NULL;
--> statement-breakpoint
PRAGMA user_version = 4;
