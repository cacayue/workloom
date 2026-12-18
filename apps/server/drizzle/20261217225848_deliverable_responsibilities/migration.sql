CREATE TABLE IF NOT EXISTS `deliverable_associations` (
	`entity_kind` text NOT NULL,
	`entity_id` text NOT NULL,
	`deliverable_ref` text NOT NULL,
	`deliverable_version` integer NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `__v16_deliverable_associations` (
	`entity_kind` text NOT NULL,
	`entity_id` text NOT NULL,
	`deliverable_ref` text NOT NULL,
	`deliverable_version` integer NOT NULL,
	`created_at` text NOT NULL,
	CONSTRAINT `deliverable_associations_pk` PRIMARY KEY(`entity_kind`, `entity_id`),
	CONSTRAINT "deliverable_assoc_kind" CHECK(entity_kind IN ('input', 'delegation')),
	CONSTRAINT "deliverable_assoc_version" CHECK(deliverable_version > 0)
);
--> statement-breakpoint
INSERT INTO `__v16_deliverable_associations` (`entity_kind`, `entity_id`, `deliverable_ref`, `deliverable_version`, `created_at`)
SELECT `entity_kind`, `entity_id`, `deliverable_ref`, `deliverable_version`, `created_at` FROM `deliverable_associations`;
--> statement-breakpoint
DROP TABLE `deliverable_associations`;
--> statement-breakpoint
ALTER TABLE `__v16_deliverable_associations` RENAME TO `deliverable_associations`;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `deliverable_responsibilities` (
	`deliverable_ref` text PRIMARY KEY,
	`project_id` text,
	`title` text,
	`scope_boundary` text,
	`owner_thread_id` text NOT NULL,
	`version` integer NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`candidate_baseline_json` text,
	`evidence_refs_json` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`closed_at` text
);
--> statement-breakpoint
CREATE TABLE `__v16_deliverable_responsibilities` (
	`deliverable_ref` text PRIMARY KEY,
	`project_id` text,
	`title` text,
	`scope_boundary` text,
	`owner_thread_id` text NOT NULL,
	`version` integer NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`candidate_baseline_json` text,
	`evidence_refs_json` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`closed_at` text,
	CONSTRAINT "deliverable_version_positive" CHECK(version > 0),
	CONSTRAINT "deliverable_status_valid" CHECK(status IN ('active', 'completed', 'terminated')),
	CONSTRAINT "deliverable_closed_at" CHECK((status = 'active' AND closed_at IS NULL) OR (status IN ('completed', 'terminated') AND closed_at IS NOT NULL))
);
--> statement-breakpoint
INSERT INTO `__v16_deliverable_responsibilities` (`deliverable_ref`, `project_id`, `title`, `scope_boundary`, `owner_thread_id`, `version`, `status`, `candidate_baseline_json`, `evidence_refs_json`, `created_at`, `updated_at`, `closed_at`)
SELECT `deliverable_ref`, `project_id`, `title`, `scope_boundary`, `owner_thread_id`, `version`, `status`, `candidate_baseline_json`, `evidence_refs_json`, `created_at`, `updated_at`, `closed_at` FROM `deliverable_responsibilities`;
--> statement-breakpoint
DROP TABLE `deliverable_responsibilities`;
--> statement-breakpoint
ALTER TABLE `__v16_deliverable_responsibilities` RENAME TO `deliverable_responsibilities`;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `responsibility_handoffs` (
	`id` text PRIMARY KEY,
	`deliverable_ref` text NOT NULL,
	`version` integer NOT NULL,
	`action` text NOT NULL,
	`from_thread_id` text,
	`to_thread_id` text NOT NULL,
	`authorization_basis` text NOT NULL,
	`operator` text NOT NULL,
	`candidate_baseline_json` text,
	`evidence_refs_json` text NOT NULL,
	`request_key` text NOT NULL,
	`payload_hash` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `__v16_responsibility_handoffs` (
	`id` text PRIMARY KEY,
	`deliverable_ref` text NOT NULL,
	`version` integer NOT NULL,
	`action` text NOT NULL,
	`from_thread_id` text,
	`to_thread_id` text NOT NULL,
	`authorization_input_id` text,
	`authorization_basis` text NOT NULL,
	`operator` text NOT NULL,
	`candidate_baseline_json` text,
	`evidence_refs_json` text NOT NULL,
	`request_key` text NOT NULL,
	`payload_hash` text NOT NULL,
	`created_at` text NOT NULL,
	CONSTRAINT `fk_responsibility_handoffs_deliverable_ref_deliverable_responsibilities_deliverable_ref_fk` FOREIGN KEY (`deliverable_ref`) REFERENCES `deliverable_responsibilities`(`deliverable_ref`),
	CONSTRAINT "responsibility_handoff_version_positive" CHECK(version > 0),
	CONSTRAINT "responsibility_handoff_action_valid" CHECK(action IN ('transfer', 'complete', 'terminate'))
);
--> statement-breakpoint
INSERT INTO `__v16_responsibility_handoffs` (`id`, `deliverable_ref`, `version`, `action`, `from_thread_id`, `to_thread_id`, `authorization_input_id`, `authorization_basis`, `operator`, `candidate_baseline_json`, `evidence_refs_json`, `request_key`, `payload_hash`, `created_at`)
SELECT `id`, `deliverable_ref`, `version`, `action`, `from_thread_id`, `to_thread_id`, NULL, `authorization_basis`, `operator`, `candidate_baseline_json`, `evidence_refs_json`, `request_key`, `payload_hash`, `created_at` FROM `responsibility_handoffs`;
--> statement-breakpoint
DROP TABLE `responsibility_handoffs`;
--> statement-breakpoint
ALTER TABLE `__v16_responsibility_handoffs` RENAME TO `responsibility_handoffs`;
--> statement-breakpoint
CREATE INDEX `deliverable_associations_ref` ON `deliverable_associations` (`deliverable_ref`,`entity_kind`);--> statement-breakpoint
CREATE INDEX `deliverable_responsibilities_owner` ON `deliverable_responsibilities` (`owner_thread_id`,`status`);--> statement-breakpoint
CREATE INDEX `deliverable_responsibilities_project` ON `deliverable_responsibilities` (`project_id`,`status`);--> statement-breakpoint
CREATE UNIQUE INDEX `responsibility_handoff_request` ON `responsibility_handoffs` (`deliverable_ref`,`request_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `responsibility_handoff_version` ON `responsibility_handoffs` (`deliverable_ref`,`version`);--> statement-breakpoint
PRAGMA user_version = 16;
