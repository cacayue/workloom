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
	`cancel_requested_at` text,
	`cancel_delivery` text,
	CONSTRAINT `fk_attempts_run_id_runs_id_fk` FOREIGN KEY (`run_id`) REFERENCES `runs`(`id`),
	CONSTRAINT "attempts_key_present" CHECK(id IS NOT NULL),
	CONSTRAINT "dispatch_kind_valid" CHECK(dispatch_kind IN ('possiblyDelivered', 'notSent', 'rejected')),
	CONSTRAINT "loss_reason_valid" CHECK(loss_reason IN ('ackLost', 'streamLost', 'hostRestart')),
	CONSTRAINT "loss_pair" CHECK((loss_reason IS NULL) = (lost_at IS NULL)),
	CONSTRAINT "cancel_evidence" CHECK((cancel_requested_at IS NULL) = (cancel_delivery IS NULL) AND cancel_delivery IN ('pending', 'acknowledged', 'rejected', 'unconfirmed')),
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
	`input_id` text NOT NULL,
	`payload_hash` text NOT NULL,
	`run_id` text,
	`created_at` text NOT NULL,
	CONSTRAINT `command_receipts_pk` PRIMARY KEY(`scope`, `command_id`),
	CONSTRAINT `fk_command_receipts_thread_id_threads_id_fk` FOREIGN KEY (`thread_id`) REFERENCES `threads`(`id`),
	CONSTRAINT `fk_command_receipts_input_id_thread_inputs_id_fk` FOREIGN KEY (`input_id`) REFERENCES `thread_inputs`(`id`),
	CONSTRAINT `fk_command_receipts_run_id_runs_id_fk` FOREIGN KEY (`run_id`) REFERENCES `runs`(`id`)
);
--> statement-breakpoint
CREATE TABLE `projects` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`workspace_root` text NOT NULL UNIQUE,
	`repository_identity` text,
	`status` text NOT NULL,
	CONSTRAINT "project_status" CHECK(status IN ('active', 'archived'))
);
--> statement-breakpoint
CREATE TABLE `runs` (
	`input_id` text NOT NULL,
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
	`awaiting_request` integer DEFAULT false NOT NULL,
	CONSTRAINT `fk_runs_input_id_thread_inputs_id_fk` FOREIGN KEY (`input_id`) REFERENCES `thread_inputs`(`id`),
	CONSTRAINT `fk_runs_thread_id_threads_id_fk` FOREIGN KEY (`thread_id`) REFERENCES `threads`(`id`),
	CONSTRAINT "runs_key_present" CHECK(id IS NOT NULL),
	CONSTRAINT "run_status" CHECK(status IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
	CONSTRAINT "run_started" CHECK((status = 'queued' AND started_at IS NULL) OR (status IN ('running', 'succeeded') AND started_at IS NOT NULL) OR status IN ('failed', 'cancelled')),
	CONSTRAINT "run_finished" CHECK((status IN ('queued', 'running')) = (finished_at IS NULL)),
	CONSTRAINT "run_result" CHECK(result_json IS NULL OR status = 'succeeded'),
	CONSTRAINT "run_error" CHECK((status = 'failed' AND error_message IS NOT NULL) OR (status != 'failed' AND error_code IS NULL AND error_message IS NULL)),
	CONSTRAINT "run_awaiting_request" CHECK(awaiting_request IN (0, 1) AND (status IN ('queued', 'running') OR awaiting_request = 0))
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
CREATE TABLE `thread_inputs` (
	`id` text PRIMARY KEY,
	`thread_id` text NOT NULL,
	`source_kind` text NOT NULL,
	`continuation_json` text,
	`delivery_mode` text NOT NULL,
	`status` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`position` integer NOT NULL,
	`prompt` text NOT NULL,
	`selection_json` text,
	`policy_json` text,
	`attachments_json` text NOT NULL,
	`target_run_id` text,
	`expected_binding_json` text,
	`last_preflight_error_json` text,
	CONSTRAINT `fk_thread_inputs_thread_id_threads_id_fk` FOREIGN KEY (`thread_id`) REFERENCES `threads`(`id`),
	CONSTRAINT `fk_thread_inputs_target_run_id_runs_id_fk` FOREIGN KEY (`target_run_id`) REFERENCES `runs`(`id`),
	CONSTRAINT "input_status" CHECK(status IN ('queued','dispatched','cancelled')),
	CONSTRAINT "input_mode" CHECK(delivery_mode IN ('auto','steer','queue')),
	CONSTRAINT "input_source" CHECK((source_kind = 'user' AND continuation_json IS NULL) OR (source_kind = 'continuation' AND continuation_json IS NOT NULL))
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
	`title` text NOT NULL,
	`queue_state` text DEFAULT 'active' NOT NULL,
	`queue_pause_reason` text,
	`settled_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "threads_key_present" CHECK(id IS NOT NULL),
	CONSTRAINT "queue_flow" CHECK(queue_state IN ('active','paused') AND (queue_pause_reason IS NULL OR (queue_state = 'paused' AND queue_pause_reason IN ('user_stop','preflight_failed')))),
	CONSTRAINT "thread_scope" CHECK(project_id IS NOT NULL OR worktree_id IS NULL)
);
--> statement-breakpoint
CREATE TABLE `worktree_slots` (
	`id` text PRIMARY KEY,
	`project_id` text NOT NULL,
	`checkout_path` text NOT NULL,
	`readonly` integer NOT NULL,
	CONSTRAINT `fk_worktree_slots_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`),
	CONSTRAINT "slot_readonly" CHECK(readonly IN (0, 1))
);
--> statement-breakpoint
CREATE INDEX `attempts_run_dispatched` ON `attempts` (`run_id`,`dispatched_at`,`id`);--> statement-breakpoint
CREATE INDEX `runs_thread_created` ON `runs` (`thread_id`,`created_at`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `runs_active_thread` ON `runs` (`thread_id`) WHERE status IN ('queued', 'running');--> statement-breakpoint
CREATE INDEX `thread_input_queue` ON `thread_inputs` (`thread_id`,`status`,`position`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `threads_list` ON `threads` (`settled_at`,updated_at DESC,id DESC);--> statement-breakpoint
CREATE UNIQUE INDEX `slot_project_checkout` ON `worktree_slots` (`project_id`,`checkout_path`);
--> statement-breakpoint
CREATE TRIGGER ledger_input_insert AFTER INSERT ON thread_inputs BEGIN
 INSERT INTO thread_events(thread_id,seq,event_type,created_at,payload_json)
 SELECT NEW.thread_id,COALESCE(MAX(seq),0)+1,'inputUpdated',NEW.updated_at,
 json_object('kind','inputUpdated','input',json_object('id',NEW.id,'status',NEW.status,'position',NEW.position,
 'deliveryMode',NEW.delivery_mode,'targetRunId',NEW.target_run_id,'updatedAt',NEW.updated_at))
 FROM thread_events WHERE thread_id=NEW.thread_id;
END;
--> statement-breakpoint
CREATE TRIGGER ledger_input_update AFTER UPDATE ON thread_inputs BEGIN
 INSERT INTO thread_events(thread_id,seq,event_type,created_at,payload_json)
 SELECT NEW.thread_id,COALESCE(MAX(seq),0)+1,'inputUpdated',NEW.updated_at,
 json_object('kind','inputUpdated','input',json_object('id',NEW.id,'status',NEW.status,'position',NEW.position,
 'deliveryMode',NEW.delivery_mode,'targetRunId',NEW.target_run_id,'updatedAt',NEW.updated_at))
 FROM thread_events WHERE thread_id=NEW.thread_id;
END;
--> statement-breakpoint
PRAGMA user_version = 2;