CREATE TABLE `projects` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`workspace_root` text NOT NULL UNIQUE,
	`repository_identity` text,
	`status` text NOT NULL,
	CONSTRAINT "project_status" CHECK(status IN ('active', 'archived'))
);
--> statement-breakpoint
CREATE TABLE `worktree_slots` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`checkout_path` text NOT NULL,
	`readonly` integer NOT NULL,
	CONSTRAINT `fk_worktree_slots_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`),
	CONSTRAINT "slot_readonly" CHECK(readonly IN (0, 1))
);
--> statement-breakpoint
ALTER TABLE `attempts` ADD COLUMN `cancel_requested_at` text;
--> statement-breakpoint
ALTER TABLE `attempts` ADD COLUMN `cancel_delivery` text
	CONSTRAINT "cancel_evidence" CHECK((cancel_requested_at IS NULL) = (cancel_delivery IS NULL) AND cancel_delivery IN ('pending', 'acknowledged', 'rejected', 'unconfirmed'));
--> statement-breakpoint
CREATE UNIQUE INDEX `slot_project_checkout` ON `worktree_slots` (`project_id`,`checkout_path`);
