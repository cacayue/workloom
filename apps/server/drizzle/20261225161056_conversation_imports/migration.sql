CREATE TABLE `conversation_archive_identity` (
	`id` integer PRIMARY KEY,
	`store_id` text NOT NULL,
	CONSTRAINT "single_archive" CHECK("id" = 1)
);
--> statement-breakpoint
CREATE TABLE `conversation_import_blocks` (
	`key` text PRIMARY KEY
);
--> statement-breakpoint
CREATE TABLE `conversation_imports` (
	`id` text PRIMARY KEY,
	`thread_id` text NOT NULL,
	`instance_id` text NOT NULL,
	`provider_thread_id` text NOT NULL,
	`project_id` text,
	`external` integer NOT NULL,
	`state` text NOT NULL,
	`issue` text,
	`imported` integer DEFAULT 0 NOT NULL,
	`conflicts` integer DEFAULT 0 NOT NULL,
	CONSTRAINT `fk_conversation_imports_thread_id_threads_id_fk` FOREIGN KEY (`thread_id`) REFERENCES `threads`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `external_messages` (
	`batch` text NOT NULL,
	`id` text NOT NULL,
	`turn` text NOT NULL,
	`role` text NOT NULL,
	`stage` text NOT NULL,
	`complete` integer NOT NULL,
	`body` text NOT NULL,
	`captured_at` text NOT NULL,
	CONSTRAINT `external_messages_pk` PRIMARY KEY(`batch`, `id`),
	CONSTRAINT `fk_external_messages_batch_conversation_imports_id_fk` FOREIGN KEY (`batch`) REFERENCES `conversation_imports`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE `conversation_messages` ADD `import_batch` text;--> statement-breakpoint
ALTER TABLE `conversation_messages` ADD `imported_version` integer;--> statement-breakpoint
ALTER TABLE `conversation_tools` ADD `import_batch` text;--> statement-breakpoint
CREATE INDEX `conversation_import_thread` ON `conversation_imports` (`thread_id`,`instance_id`,`provider_thread_id`);
--> statement-breakpoint
-- Queue only pre-existing completed attempts. No provider discovery or scan.
INSERT INTO conversation_imports(id, thread_id, instance_id, provider_thread_id, project_id, external, state)
SELECT lower(hex(randomblob(16))), r.thread_id, a.instance_id, a.provider_thread_id, t.project_id, 0, 'pending'
FROM attempts a JOIN runs r ON r.id = a.run_id JOIN threads t ON t.id = r.thread_id
JOIN thread_provider_bindings b ON b.thread_id = t.id AND b.instance_id = a.instance_id
  AND b.provider_thread_id = a.provider_thread_id
WHERE a.provider_turn_id IS NOT NULL AND a.native_outcome = 'completed'
  AND json_extract(r.first_context_json, '$.projectId') IS t.project_id
  AND NOT EXISTS (SELECT 1 FROM conversation_deletions d WHERE d.thread_id = t.id)
  AND NOT EXISTS (SELECT 1 FROM conversation_messages m WHERE m.attempt_id = a.id)
GROUP BY t.id, a.instance_id, a.provider_thread_id;
