CREATE TABLE `delegation_audit_events` (
	`id` text PRIMARY KEY,
	`delegation_id` text NOT NULL,
	`event_kind` text NOT NULL,
	`run_id` text,
	`attempt_id` text,
	`payload_json` text NOT NULL,
	`created_at` text NOT NULL,
	CONSTRAINT `fk_delegation_audit_events_delegation_id_delegations_id_fk` FOREIGN KEY (`delegation_id`) REFERENCES `delegations`(`id`)
);
--> statement-breakpoint
CREATE TABLE `delegations` (
	`id` text PRIMARY KEY,
	`parent_thread_id` text NOT NULL,
	`parent_run_id` text NOT NULL,
	`short_handle` text NOT NULL,
	`request_key` text NOT NULL,
	`payload_hash` text NOT NULL,
	`depth` integer NOT NULL,
	`requested_target_json` text NOT NULL,
	`actual_target_json` text,
	`child_thread_id` text NOT NULL,
	`bound_run_id` text,
	`bound_attempt_id` text,
	`status` text NOT NULL,
	`before_fingerprint` text,
	`after_fingerprint` text,
	`readonly_verification` text,
	`result_ref_json` text,
	`error_code` text,
	`error_message` text,
	`cancel_requested_at` text,
	`cleanup_state` text DEFAULT 'none' NOT NULL,
	`notified_input_id` text,
	`read_at` text,
	`consumed_by_run_id` text,
	`consumed_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`settled_at` text,
	CONSTRAINT `fk_delegations_parent_thread_id_threads_id_fk` FOREIGN KEY (`parent_thread_id`) REFERENCES `threads`(`id`),
	CONSTRAINT `fk_delegations_parent_run_id_runs_id_fk` FOREIGN KEY (`parent_run_id`) REFERENCES `runs`(`id`),
	CONSTRAINT `fk_delegations_child_thread_id_threads_id_fk` FOREIGN KEY (`child_thread_id`) REFERENCES `threads`(`id`),
	CONSTRAINT `fk_delegations_bound_run_id_runs_id_fk` FOREIGN KEY (`bound_run_id`) REFERENCES `runs`(`id`),
	CONSTRAINT `fk_delegations_bound_attempt_id_attempts_id_fk` FOREIGN KEY (`bound_attempt_id`) REFERENCES `attempts`(`id`),
	CONSTRAINT `fk_delegations_notified_input_id_thread_inputs_id_fk` FOREIGN KEY (`notified_input_id`) REFERENCES `thread_inputs`(`id`),
	CONSTRAINT `fk_delegations_consumed_by_run_id_runs_id_fk` FOREIGN KEY (`consumed_by_run_id`) REFERENCES `runs`(`id`),
	CONSTRAINT "delegation_depth" CHECK(depth = 1),
	CONSTRAINT "delegation_status" CHECK(status IN ('queued','starting','running','blocked','recovering','awaiting_restart_continuation','completed','failed','child_exited','interrupted','cancelled')),
	CONSTRAINT "delegation_cleanup_state" CHECK(cleanup_state IN ('none','pending','done')),
	CONSTRAINT "delegation_readonly_verification" CHECK(readonly_verification IS NULL OR readonly_verification IN ('clean','violation','unverifiable'))
);
--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_threads` (
	`id` text PRIMARY KEY,
	`project_id` text,
	`worktree_id` text,
	`parent_thread_id` text,
	`read_only` integer DEFAULT 0 NOT NULL,
	`title` text NOT NULL,
	`queue_state` text DEFAULT 'active' NOT NULL,
	`queue_pause_reason` text,
	`archived_at` text,
	`settled_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "threads_key_present" CHECK(id IS NOT NULL),
	CONSTRAINT "thread_read_only" CHECK(read_only IN (0, 1)),
	CONSTRAINT "queue_flow" CHECK(queue_state IN ('active','paused') AND (queue_pause_reason IS NULL OR (queue_state = 'paused' AND queue_pause_reason IN ('user_stop','preflight_failed')))),
	CONSTRAINT "thread_scope" CHECK(project_id IS NOT NULL OR worktree_id IS NULL)
);
--> statement-breakpoint
INSERT INTO `__new_threads`(`id`, `project_id`, `worktree_id`, `title`, `queue_state`, `queue_pause_reason`, `archived_at`, `settled_at`, `created_at`, `updated_at`) SELECT `id`, `project_id`, `worktree_id`, `title`, `queue_state`, `queue_pause_reason`, `archived_at`, `settled_at`, `created_at`, `updated_at` FROM `threads`;--> statement-breakpoint
DROP TABLE `threads`;--> statement-breakpoint
ALTER TABLE `__new_threads` RENAME TO `threads`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_thread_inputs` (
	`id` text PRIMARY KEY,
	`thread_id` text NOT NULL,
	`source_kind` text NOT NULL,
	`continuation_json` text,
	`delegation_id` text,
	`delegation_meta_json` text,
	`delivery_mode` text NOT NULL,
	`status` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`position` integer NOT NULL,
	`prompt` text NOT NULL,
	`selection_json` text,
	`policy_json` text,
	`references_json` text,
	`attachments_json` text NOT NULL,
	`target_run_id` text,
	`expected_binding_json` text,
	`last_preflight_error_json` text,
	CONSTRAINT `fk_thread_inputs_thread_id_threads_id_fk` FOREIGN KEY (`thread_id`) REFERENCES `threads`(`id`),
	CONSTRAINT `fk_thread_inputs_target_run_id_runs_id_fk` FOREIGN KEY (`target_run_id`) REFERENCES `runs`(`id`),
	CONSTRAINT "input_status" CHECK(status IN ('queued','dispatched','cancelled')),
	CONSTRAINT "input_mode" CHECK(delivery_mode IN ('auto','steer','queue')),
	CONSTRAINT "input_source" CHECK((source_kind = 'user' AND continuation_json IS NULL AND delegation_id IS NULL AND delegation_meta_json IS NULL) OR (source_kind = 'continuation' AND continuation_json IS NOT NULL AND delegation_id IS NULL AND delegation_meta_json IS NULL) OR (source_kind = 'delegation_result' AND continuation_json IS NULL AND delegation_id IS NOT NULL AND delegation_meta_json IS NOT NULL AND delivery_mode = 'queue'))
);
--> statement-breakpoint
INSERT INTO `__new_thread_inputs`(`id`, `thread_id`, `source_kind`, `continuation_json`, `delivery_mode`, `status`, `created_at`, `updated_at`, `position`, `prompt`, `selection_json`, `policy_json`, `references_json`, `attachments_json`, `target_run_id`, `expected_binding_json`, `last_preflight_error_json`) SELECT `id`, `thread_id`, `source_kind`, `continuation_json`, `delivery_mode`, `status`, `created_at`, `updated_at`, `position`, `prompt`, `selection_json`, `policy_json`, `references_json`, `attachments_json`, `target_run_id`, `expected_binding_json`, `last_preflight_error_json` FROM `thread_inputs`;--> statement-breakpoint
DROP TABLE `thread_inputs`;--> statement-breakpoint
ALTER TABLE `__new_thread_inputs` RENAME TO `thread_inputs`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `threads_visible_list` ON `threads` (updated_at DESC,id DESC) WHERE archived_at IS NULL;--> statement-breakpoint
CREATE INDEX `threads_list` ON `threads` (`settled_at`,updated_at DESC,id DESC);--> statement-breakpoint
CREATE INDEX `threads_parent` ON `threads` (`parent_thread_id`) WHERE parent_thread_id IS NOT NULL;--> statement-breakpoint
CREATE INDEX `thread_input_queue` ON `thread_inputs` (`thread_id`,`status`,`position`,`created_at`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `thread_inputs_delegation_once` ON `thread_inputs` (`delegation_id`) WHERE delegation_id IS NOT NULL;--> statement-breakpoint
CREATE INDEX `delegation_audit_by_delegation` ON `delegation_audit_events` (`delegation_id`,`created_at`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `delegations_parent_handle` ON `delegations` (`parent_thread_id`,`short_handle`);--> statement-breakpoint
CREATE UNIQUE INDEX `delegations_parent_request` ON `delegations` (`parent_thread_id`,`request_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `delegations_child_thread` ON `delegations` (`child_thread_id`);--> statement-breakpoint
CREATE INDEX `delegations_parent_status` ON `delegations` (`parent_thread_id`,`status`);--> statement-breakpoint
CREATE TRIGGER ledger_input_insert AFTER INSERT ON thread_inputs BEGIN
 INSERT INTO thread_events(thread_id,seq,event_type,created_at,payload_json)
 SELECT NEW.thread_id,COALESCE(MAX(seq),0)+1,'inputUpdated',NEW.updated_at,
 input_updated_payload(NEW.id, NEW.status, NEW.position, NEW.delivery_mode, NEW.target_run_id, NEW.updated_at)
 FROM thread_events WHERE thread_id=NEW.thread_id;
END;--> statement-breakpoint
CREATE TRIGGER ledger_input_update AFTER UPDATE ON thread_inputs BEGIN
 INSERT INTO thread_events(thread_id,seq,event_type,created_at,payload_json)
 SELECT NEW.thread_id,COALESCE(MAX(seq),0)+1,'inputUpdated',NEW.updated_at,
 input_updated_payload(NEW.id, NEW.status, NEW.position, NEW.delivery_mode, NEW.target_run_id, NEW.updated_at)
 FROM thread_events WHERE thread_id=NEW.thread_id;
END;--> statement-breakpoint
PRAGMA user_version = 7;