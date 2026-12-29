CREATE TABLE `request_answers` (
	`id` integer PRIMARY KEY,
	`attempt_id` text NOT NULL,
	`request_id` text NOT NULL,
	`kind` text NOT NULL,
	`parent_run_id` text,
	`started_at` text NOT NULL,
	`state` text NOT NULL,
	`pending_audit` text,
	CONSTRAINT `fk_request_answers_attempt_id_attempts_id_fk` FOREIGN KEY (`attempt_id`) REFERENCES `attempts`(`id`) ON DELETE CASCADE,
	CONSTRAINT "request_answer_actor" CHECK(kind = 'user_input' OR (kind = 'approval' AND parent_run_id IS NULL)),
	CONSTRAINT "request_answer_state" CHECK(state IN ('unconfirmed', 'auditPending', 'recorded', 'notSent', 'rejected') AND (state = 'auditPending') = (pending_audit IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `request_answer_claim` ON `request_answers` (`attempt_id`,`request_id`) WHERE state NOT IN ('notSent', 'rejected');--> statement-breakpoint
CREATE INDEX `request_answer_recovery` ON `request_answers` (`state`,`attempt_id`) WHERE state IN ('unconfirmed', 'auditPending');