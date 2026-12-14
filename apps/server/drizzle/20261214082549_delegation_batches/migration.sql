ALTER TABLE `delegations` ADD `result_body` text;--> statement-breakpoint
ALTER TABLE `delegations` ADD `read_by_run_id` text REFERENCES runs(id);--> statement-breakpoint
DROP INDEX `thread_inputs_delegation_once`;--> statement-breakpoint
CREATE INDEX `queued_delegation_results` ON `thread_inputs` (`thread_id`,`position`) WHERE source_kind = 'delegation_result' AND status = 'queued';--> statement-breakpoint
UPDATE thread_inputs SET delegation_meta_json = json_array(json(delegation_meta_json))
WHERE source_kind = 'delegation_result';--> statement-breakpoint
PRAGMA user_version = 10;
