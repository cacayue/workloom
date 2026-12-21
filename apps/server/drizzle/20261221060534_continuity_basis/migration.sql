CREATE TABLE `continuity_anchors` (
	`thread_id` text NOT NULL,
	`kind` text NOT NULL,
	`subject_id` text NOT NULL,
	`version` integer NOT NULL,
	`first_seq` integer,
	`last_seq` integer NOT NULL,
	`steer_seq` integer,
	CONSTRAINT `continuity_anchors_pk` PRIMARY KEY(`thread_id`, `kind`, `subject_id`),
	CONSTRAINT `fk_continuity_anchors_thread_id_threads_id_fk` FOREIGN KEY (`thread_id`) REFERENCES `threads`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `continuity_facts` (
	`thread_id` text NOT NULL,
	`seq` integer NOT NULL,
	`version` integer NOT NULL,
	`created_at` text NOT NULL,
	`basis_json` text NOT NULL,
	CONSTRAINT `continuity_facts_pk` PRIMARY KEY(`thread_id`, `seq`),
	CONSTRAINT `fk_continuity_facts_thread_id_threads_id_fk` FOREIGN KEY (`thread_id`) REFERENCES `threads`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `thread_clocks` (
	`thread_id` text PRIMARY KEY,
	`high_water` integer NOT NULL,
	CONSTRAINT `fk_thread_clocks_thread_id_threads_id_fk` FOREIGN KEY (`thread_id`) REFERENCES `threads`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE `thread_inputs` ADD `retry_of_input_id` text;
--> statement-breakpoint
INSERT INTO thread_clocks SELECT thread_id, MAX(seq) FROM thread_events GROUP BY thread_id;
--> statement-breakpoint
CREATE TRIGGER continuity_clock AFTER INSERT ON thread_events BEGIN
 INSERT INTO thread_clocks VALUES (NEW.thread_id, NEW.seq)
 ON CONFLICT(thread_id) DO UPDATE SET high_water=MAX(high_water,NEW.seq);
END;
--> statement-breakpoint
DROP TRIGGER ledger_input_insert;
--> statement-breakpoint
DROP TRIGGER ledger_input_update;
--> statement-breakpoint
CREATE TRIGGER ledger_input_insert AFTER INSERT ON thread_inputs BEGIN
 INSERT INTO thread_events(thread_id,seq,event_type,created_at,payload_json)
 SELECT NEW.thread_id,COALESCE((SELECT high_water FROM thread_clocks WHERE thread_id=NEW.thread_id),0)+1,'inputUpdated',NEW.updated_at,
 input_updated_payload(NEW.id, NEW.status, NEW.position, NEW.delivery_mode, NEW.target_run_id, NEW.updated_at)
 FROM threads WHERE id=NEW.thread_id;
END;
--> statement-breakpoint
CREATE TRIGGER ledger_input_update AFTER UPDATE ON thread_inputs BEGIN
 INSERT INTO thread_events(thread_id,seq,event_type,created_at,payload_json)
 SELECT NEW.thread_id,COALESCE((SELECT high_water FROM thread_clocks WHERE thread_id=NEW.thread_id),0)+1,'inputUpdated',NEW.updated_at,
 input_updated_payload(NEW.id, NEW.status, NEW.position, NEW.delivery_mode, NEW.target_run_id, NEW.updated_at)
 FROM threads WHERE id=NEW.thread_id;
END;
--> statement-breakpoint
CREATE TRIGGER continuity_anchor AFTER INSERT ON thread_events
WHEN NEW.event_type IN ('inputUpdated','attemptUpdated') BEGIN
 INSERT INTO continuity_anchors(thread_id,kind,subject_id,version,first_seq,last_seq,steer_seq)
 VALUES(NEW.thread_id,NEW.event_type,CASE WHEN NEW.event_type='inputUpdated'
 THEN json_extract(NEW.payload_json,'$.input.id') ELSE NEW.attempt_id END,1,NEW.seq,NEW.seq,
 CASE WHEN json_extract(NEW.payload_json,'$.input.status')='dispatched'
 AND json_extract(NEW.payload_json,'$.input.deliveryMode')='steer' THEN NEW.seq END)
 ON CONFLICT(thread_id,kind,subject_id) DO UPDATE SET
 last_seq=excluded.last_seq, steer_seq=COALESCE(steer_seq,excluded.steer_seq);
END;
--> statement-breakpoint
-- Only an unbroken prefix proves that the first surviving update was the original one.
WITH ordered AS (
 SELECT thread_id,seq,event_type,attempt_id,payload_json,
        row_number() OVER (PARTITION BY thread_id ORDER BY seq) AS ordinal
 FROM thread_events
)
INSERT INTO continuity_anchors(thread_id,kind,subject_id,version,first_seq,last_seq,steer_seq)
SELECT thread_id,event_type,CASE WHEN event_type='inputUpdated' THEN json_extract(payload_json,'$.input.id') ELSE attempt_id END AS subject_id,
 0,MIN(CASE WHEN seq=ordinal THEN seq END),MAX(seq),MIN(CASE WHEN seq=ordinal AND json_extract(payload_json,'$.input.status')='dispatched'
 AND json_extract(payload_json,'$.input.deliveryMode')='steer' THEN seq END)
FROM ordered WHERE event_type IN ('inputUpdated','attemptUpdated') AND json_valid(payload_json)
GROUP BY 1,2,3 HAVING subject_id IS NOT NULL;
--> statement-breakpoint
INSERT INTO continuity_facts(thread_id,seq,version,created_at,basis_json)
SELECT thread_id,seq,0,created_at,json_object('marker',json_remove(json_extract(payload_json,'$.marker'),
 '$.summary','$.errorMessage','$.operator','$.authorizationBasis','$.action','$.fromThreadId','$.toThreadId'))
FROM thread_events WHERE event_type='systemMarkerRecorded' AND json_valid(payload_json)
 AND json_extract(payload_json,'$.marker.markerKind') IN ('context_handoff','context_compaction','responsibility_handoff','late_delegation_notice','stale_responsibility_blocked');
--> statement-breakpoint
-- An update after upgrade must not become a missing legacy acceptance or dispatch.
INSERT OR IGNORE INTO continuity_anchors(thread_id,kind,subject_id,version,first_seq,last_seq)
SELECT thread_id,'inputUpdated',id,0,NULL,0 FROM thread_inputs
UNION ALL
SELECT runs.thread_id,'attemptUpdated',attempts.id,0,NULL,0 FROM attempts JOIN runs ON runs.id=attempts.run_id;
