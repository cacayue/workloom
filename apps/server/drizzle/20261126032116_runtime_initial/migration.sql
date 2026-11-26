CREATE TABLE `attempts` (
	`id` text PRIMARY KEY,
	`run_id` text NOT NULL,
	`instance_id` text NOT NULL,
	`dispatched_at` text NOT NULL,
	`dispatch_kind` text NOT NULL,
	`dispatch_decided_at` text,
	`dispatch_error_code` text,
	`dispatch_error_message` text,
	`loss_reason` text,
	`lost_at` text,
	`provider_thread_id` text NOT NULL,
	`provider_session_id` text NOT NULL,
	`correlation_key` text,
	`provider_turn_id` text,
	`native_started_at` text,
	`native_outcome` text,
	`native_terminal_observed_at` text,
	`native_ended_at` text,
	`native_error_code` text,
	`native_error_message` text,
	`released_at` text,
	`released_by` text,
	CONSTRAINT `fk_attempts_run_id_runs_id_fk` FOREIGN KEY (`run_id`) REFERENCES `runs`(`id`),
	CONSTRAINT "attempts_key_present" CHECK(id IS NOT NULL),
	CONSTRAINT "dispatch_kind_valid" CHECK(dispatch_kind IN ('possiblyDelivered', 'notSent', 'rejected')),
	CONSTRAINT "loss_reason_valid" CHECK(loss_reason IN ('ackLost', 'streamLost', 'hostRestart')),
	CONSTRAINT "loss_pair" CHECK((loss_reason IS NULL) = (lost_at IS NULL)),
	CONSTRAINT "release_pair" CHECK((released_at IS NULL) = (released_by IS NULL)),
	CONSTRAINT "release_after_loss" CHECK(released_at IS NULL OR lost_at IS NOT NULL),
	CONSTRAINT "dispatch_evidence" CHECK((dispatch_kind = 'possiblyDelivered' AND dispatch_decided_at IS NULL AND dispatch_error_code IS NULL AND dispatch_error_message IS NULL) OR (dispatch_kind IN ('notSent', 'rejected') AND dispatch_decided_at IS NOT NULL AND dispatch_error_message IS NOT NULL AND lost_at IS NULL AND provider_turn_id IS NULL)),
	CONSTRAINT "native_turn" CHECK(provider_turn_id IS NOT NULL OR (native_started_at IS NULL AND native_outcome IS NULL)),
	CONSTRAINT "native_outcome_valid" CHECK(native_outcome IN ('completed', 'failed', 'cancelled', 'interrupted')),
	CONSTRAINT "terminal_pair" CHECK((native_outcome IS NULL) = (native_terminal_observed_at IS NULL)),
	CONSTRAINT "native_end" CHECK(native_ended_at IS NULL OR native_outcome IS NOT NULL),
	CONSTRAINT "native_error" CHECK((native_error_code IS NULL AND native_error_message IS NULL) OR (native_outcome IS 'failed' AND native_error_message IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE `command_receipts` (
	`scope` text NOT NULL,
	`command_id` text NOT NULL,
	`thread_id` text NOT NULL,
	`payload_hash` text NOT NULL,
	`run_id` text NOT NULL,
	`created_at` text NOT NULL,
	CONSTRAINT `command_receipts_pk` PRIMARY KEY(`scope`, `command_id`),
	CONSTRAINT `fk_command_receipts_thread_id_threads_id_fk` FOREIGN KEY (`thread_id`) REFERENCES `threads`(`id`),
	CONSTRAINT `fk_command_receipts_run_id_runs_id_fk` FOREIGN KEY (`run_id`) REFERENCES `runs`(`id`)
);
--> statement-breakpoint
CREATE TABLE `outbox_dispatches` (
	`run_id` text PRIMARY KEY,
	`prompt` text NOT NULL,
	`status` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `fk_outbox_dispatches_run_id_runs_id_fk` FOREIGN KEY (`run_id`) REFERENCES `runs`(`id`),
	CONSTRAINT "outbox_dispatches_key_present" CHECK(run_id IS NOT NULL),
	CONSTRAINT "outbox_status" CHECK(status IN ('pending', 'claimed', 'done', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE `runs` (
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
	CONSTRAINT "run_status" CHECK(status IN ('queued', 'running', 'succeeded', 'failed', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE `thread_events` (
	`thread_id` text NOT NULL,
	`seq` integer NOT NULL,
	`event_type` text NOT NULL,
	`run_id` text,
	`attempt_id` text,
	`payload_json` text NOT NULL,
	`created_at` text NOT NULL,
	CONSTRAINT `thread_events_pk` PRIMARY KEY(`thread_id`, `seq`),
	CONSTRAINT `fk_thread_events_thread_id_threads_id_fk` FOREIGN KEY (`thread_id`) REFERENCES `threads`(`id`),
	CONSTRAINT `fk_thread_events_run_id_runs_id_fk` FOREIGN KEY (`run_id`) REFERENCES `runs`(`id`),
	CONSTRAINT `fk_thread_events_attempt_id_attempts_id_fk` FOREIGN KEY (`attempt_id`) REFERENCES `attempts`(`id`)
);
--> statement-breakpoint
CREATE TABLE `thread_provider_bindings` (
	`thread_id` text NOT NULL,
	`instance_id` text NOT NULL,
	`provider_thread_id` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `thread_provider_bindings_pk` PRIMARY KEY(`thread_id`, `instance_id`),
	CONSTRAINT `fk_thread_provider_bindings_thread_id_threads_id_fk` FOREIGN KEY (`thread_id`) REFERENCES `threads`(`id`)
);
--> statement-breakpoint
CREATE TABLE `threads` (
	`id` text PRIMARY KEY,
	`project_id` text,
	`worktree_id` text,
	`title` text,
	`status` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "threads_key_present" CHECK(id IS NOT NULL),
	CONSTRAINT "thread_status" CHECK(status IN ('active', 'archived')),
	CONSTRAINT "thread_scope" CHECK(project_id IS NOT NULL OR worktree_id IS NULL)
);
--> statement-breakpoint
CREATE INDEX `attempts_run_dispatched` ON `attempts` (`run_id`,`dispatched_at`,`id`);--> statement-breakpoint
CREATE INDEX `outbox_status_created` ON `outbox_dispatches` (`status`,`created_at`,`run_id`);--> statement-breakpoint
CREATE INDEX `runs_thread_created` ON `runs` (`thread_id`,`created_at`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `runs_active_thread` ON `runs` (`thread_id`) WHERE status IN ('queued', 'running');--> statement-breakpoint
CREATE INDEX `threads_list` ON `threads` (`status`,updated_at DESC,id DESC);