INSERT INTO thread_events(thread_id, seq, event_type, run_id, payload_json, created_at)
SELECT r.thread_id, COALESCE((SELECT MAX(seq) FROM thread_events WHERE thread_id=r.thread_id),0)
 + ROW_NUMBER() OVER (PARTITION BY r.thread_id ORDER BY r.created_at,r.id,i.seq),
 'timelineItemRecorded',r.id,json_object('kind','timelineItemRecorded','runId',r.id,'item',
 json_patch(json_object('kind',i.item_kind,'refId',i.item_ref_id,'seq',i.seq,'startedAt',i.started_at),json_object('finishedAt',i.finished_at))),i.started_at
FROM run_timeline_items i JOIN runs r ON i.run_id=r.id;
--> statement-breakpoint
DROP INDEX `run_timeline_item_ref`;--> statement-breakpoint
DROP TABLE `run_timeline_items`;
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
