ALTER TABLE `delegations` RENAME COLUMN `write_scope` TO `runtime_mode`;--> statement-breakpoint
UPDATE `delegations` SET `runtime_mode` = 'auto' WHERE `runtime_mode` = 'workspace-write';
--> statement-breakpoint
PRAGMA user_version = 11;
