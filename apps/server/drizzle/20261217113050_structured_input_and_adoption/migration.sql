ALTER TABLE `delegations` ADD `preset_source_json` text;--> statement-breakpoint
ALTER TABLE `delegations` ADD `adoption_snapshot_json` text;--> statement-breakpoint
ALTER TABLE `delegations` ADD `adoption_settled_json` text;--> statement-breakpoint
ALTER TABLE `thread_inputs` ADD `prompt_fragments_json` text;--> statement-breakpoint
ALTER TABLE `thread_inputs` ADD `execution_mentions_json` text;--> statement-breakpoint
ALTER TABLE `thread_inputs` ADD `main_preset_json` text;--> statement-breakpoint
DROP TRIGGER IF EXISTS `ledger_input_update`;--> statement-breakpoint
UPDATE `thread_inputs`
SET `execution_mentions_json` = (
  SELECT CASE
    WHEN json_array_length(json_extract(e.payload_json, '$.marker.mentions')) > 0
    THEN json_extract(e.payload_json, '$.marker.mentions')
    ELSE NULL
  END
  FROM `thread_events` e
  WHERE e.thread_id = `thread_inputs`.thread_id
    AND e.event_type = 'systemMarkerRecorded'
    AND json_extract(e.payload_json, '$.marker.markerKind') = 'execution_mentions_attached'
    AND json_extract(e.payload_json, '$.marker.inputId') = `thread_inputs`.id
  ORDER BY e.seq DESC
  LIMIT 1
)
WHERE EXISTS (
  SELECT 1 FROM `thread_events` e
  WHERE e.thread_id = `thread_inputs`.thread_id
    AND e.event_type = 'systemMarkerRecorded'
    AND json_extract(e.payload_json, '$.marker.markerKind') = 'execution_mentions_attached'
    AND json_extract(e.payload_json, '$.marker.inputId') = `thread_inputs`.id
);--> statement-breakpoint
UPDATE `thread_inputs`
SET `prompt_fragments_json` = validate_prompt_fragments_json(
  `thread_inputs`.prompt,
  (
    SELECT CASE
      WHEN json_array_length(json_extract(e.payload_json, '$.marker.fragments')) > 0
      THEN json_extract(e.payload_json, '$.marker.fragments')
      ELSE NULL
    END
    FROM `thread_events` e
    WHERE e.thread_id = `thread_inputs`.thread_id
      AND e.event_type = 'systemMarkerRecorded'
      AND json_extract(e.payload_json, '$.marker.markerKind') = 'prompt_fragments_recorded'
      AND json_extract(e.payload_json, '$.marker.inputId') = `thread_inputs`.id
    ORDER BY e.seq DESC
    LIMIT 1
  ),
  `thread_inputs`.references_json,
  `thread_inputs`.execution_mentions_json
)
WHERE EXISTS (
  SELECT 1 FROM `thread_events` e
  WHERE e.thread_id = `thread_inputs`.thread_id
    AND e.event_type = 'systemMarkerRecorded'
    AND json_extract(e.payload_json, '$.marker.markerKind') = 'prompt_fragments_recorded'
    AND json_extract(e.payload_json, '$.marker.inputId') = `thread_inputs`.id
);--> statement-breakpoint
UPDATE `thread_inputs`
SET `main_preset_json` = (
  SELECT json_remove(json_extract(e.payload_json, '$.marker'), '$.markerKind', '$.inputId')
  FROM `thread_events` e
  WHERE e.thread_id = `thread_inputs`.thread_id
    AND e.event_type = 'systemMarkerRecorded'
    AND json_extract(e.payload_json, '$.marker.markerKind') = 'main_preset_applied'
    AND json_extract(e.payload_json, '$.marker.inputId') = `thread_inputs`.id
  ORDER BY e.seq DESC
  LIMIT 1
)
WHERE EXISTS (
  SELECT 1 FROM `thread_events` e
  WHERE e.thread_id = `thread_inputs`.thread_id
    AND e.event_type = 'systemMarkerRecorded'
    AND json_extract(e.payload_json, '$.marker.markerKind') = 'main_preset_applied'
    AND json_extract(e.payload_json, '$.marker.inputId') = `thread_inputs`.id
);--> statement-breakpoint
CREATE TRIGGER ledger_input_update AFTER UPDATE ON thread_inputs BEGIN
 INSERT INTO thread_events(thread_id,seq,event_type,created_at,payload_json)
 SELECT NEW.thread_id,COALESCE(MAX(seq),0)+1,'inputUpdated',NEW.updated_at,
 input_updated_payload(NEW.id, NEW.status, NEW.position, NEW.delivery_mode, NEW.target_run_id, NEW.updated_at)
 FROM thread_events WHERE thread_id=NEW.thread_id;
END;--> statement-breakpoint
UPDATE `delegations`
SET `adoption_snapshot_json` = (
  SELECT CASE
    WHEN json_type(json_extract(e.payload_json, '$.marker'), '$.skills') = 'array'
      AND json_array_length(json_extract(e.payload_json, '$.marker.skills')) > 0
    THEN json_set(
      json_remove(json_extract(e.payload_json, '$.marker'), '$.markerKind', '$.delegationId', '$.inputId', '$.runId', '$.skills'),
      '$.selectedSkills',
      json(json_extract(e.payload_json, '$.marker.skills'))
    )
    ELSE json_remove(json_extract(e.payload_json, '$.marker'), '$.markerKind', '$.delegationId', '$.inputId', '$.runId', '$.skills')
  END
  FROM `thread_events` e
  WHERE e.thread_id = `delegations`.child_thread_id
    AND e.event_type = 'systemMarkerRecorded'
    AND json_extract(e.payload_json, '$.marker.markerKind') = 'delegation_adoption'
    AND json_extract(e.payload_json, '$.marker.delegationId') = `delegations`.id
  ORDER BY e.seq DESC
  LIMIT 1
)
WHERE EXISTS (
  SELECT 1 FROM `thread_events` e
  WHERE e.thread_id = `delegations`.child_thread_id
    AND e.event_type = 'systemMarkerRecorded'
    AND json_extract(e.payload_json, '$.marker.markerKind') = 'delegation_adoption'
    AND json_extract(e.payload_json, '$.marker.delegationId') = `delegations`.id
);--> statement-breakpoint
UPDATE `delegations`
SET `adoption_settled_json` = (
  SELECT json_extract(e.payload_json, '$.marker.adoption')
  FROM `thread_events` e
  WHERE e.thread_id = `delegations`.child_thread_id
    AND e.event_type = 'systemMarkerRecorded'
    AND json_extract(e.payload_json, '$.marker.markerKind') = 'delegation_adoption_settled'
    AND json_extract(e.payload_json, '$.marker.delegationId') = `delegations`.id
  ORDER BY e.seq DESC
  LIMIT 1
)
WHERE EXISTS (
  SELECT 1 FROM `thread_events` e
  WHERE e.thread_id = `delegations`.child_thread_id
    AND e.event_type = 'systemMarkerRecorded'
    AND json_extract(e.payload_json, '$.marker.markerKind') = 'delegation_adoption_settled'
    AND json_extract(e.payload_json, '$.marker.delegationId') = `delegations`.id
);--> statement-breakpoint
UPDATE `delegations`
SET `preset_source_json` = COALESCE(
  json_extract(`adoption_settled_json`, '$.presetSource'),
  json_extract(`adoption_snapshot_json`, '$.presetSource')
)
WHERE `adoption_settled_json` IS NOT NULL OR `adoption_snapshot_json` IS NOT NULL;--> statement-breakpoint
PRAGMA user_version = 15;
