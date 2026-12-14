ALTER TABLE `delegations` ADD `role` text;--> statement-breakpoint
ALTER TABLE `delegations` ADD `title` text;--> statement-breakpoint
ALTER TABLE `threads` ADD `collaboration_enabled` integer DEFAULT false NOT NULL;--> statement-breakpoint
PRAGMA user_version = 9;
