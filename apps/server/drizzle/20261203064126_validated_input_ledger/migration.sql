DROP TRIGGER ledger_input_insert;
--> statement-breakpoint
DROP TRIGGER ledger_input_update;
--> statement-breakpoint
CREATE TRIGGER ledger_input_insert AFTER INSERT ON thread_inputs BEGIN
 INSERT INTO thread_events(thread_id,seq,event_type,created_at,payload_json)
 SELECT NEW.thread_id,COALESCE(MAX(seq),0)+1,'inputUpdated',NEW.updated_at,
 input_updated_payload(NEW.id, NEW.status, NEW.position, NEW.delivery_mode, NEW.target_run_id, NEW.updated_at)
 FROM thread_events WHERE thread_id=NEW.thread_id;
END;
--> statement-breakpoint
CREATE TRIGGER ledger_input_update AFTER UPDATE ON thread_inputs BEGIN
 INSERT INTO thread_events(thread_id,seq,event_type,created_at,payload_json)
 SELECT NEW.thread_id,COALESCE(MAX(seq),0)+1,'inputUpdated',NEW.updated_at,
 input_updated_payload(NEW.id, NEW.status, NEW.position, NEW.delivery_mode, NEW.target_run_id, NEW.updated_at)
 FROM thread_events WHERE thread_id=NEW.thread_id;
END;
--> statement-breakpoint
PRAGMA user_version = 3;