-- The migrator holds the write transaction through the journal insert.
CREATE TEMP TABLE cutover_guard (
  writer_idle INTEGER CONSTRAINT unconfirmed_writer CHECK(writer_idle),
  mapped INTEGER CONSTRAINT unmapped_work CHECK(mapped)
);
--> statement-breakpoint
INSERT INTO cutover_guard SELECT
  NOT EXISTS (SELECT 1 FROM runs WHERE (status='running' OR awaiting_request)
    AND first_context_json->>'$.policy.runtimeMode' IS NOT 'read-only')
  -- Loss alone is not exit evidence. finishCleanup marks all unresolved attempts on its Run lost.
  AND NOT EXISTS (
    SELECT 1 FROM attempts a WHERE a.dispatch_kind='possiblyDelivered' AND a.native_outcome IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM delegations d JOIN runs r ON r.id=d.bound_run_id
        WHERE r.id=a.run_id AND r.thread_id=d.child_thread_id AND r.finished_at IS NOT NULL
          AND d.cleanup_state='done' AND d.status='cancelled' AND a.lost_at IS NOT NULL
      )
  )
  AND NOT EXISTS (SELECT 1 FROM delegations WHERE (runtime_mode!='read-only' AND status IN ('starting','running','blocked','recovering')) OR cleanup_state='pending'), 1;
--> statement-breakpoint

INSERT INTO cutover_guard SELECT 1,
  NOT EXISTS (SELECT 1 FROM pragma_foreign_key_check)
  AND NOT EXISTS (
    SELECT 1 FROM delegations d JOIN runs p ON p.id=d.parent_run_id
    LEFT JOIN runs b ON b.id=d.bound_run_id LEFT JOIN thread_inputs f ON f.id=d.follow_up_input_id
    LEFT JOIN attempts a ON a.id=d.bound_attempt_id
    WHERE p.thread_id!=d.parent_thread_id OR b.thread_id!=d.child_thread_id OR f.thread_id!=d.child_thread_id
      OR (d.bound_attempt_id IS NOT NULL AND a.run_id IS NOT d.bound_run_id
        -- settleSteeredFollowUps copies the finished target Run, sharing its owner's Attempt.
        AND NOT EXISTS (
          SELECT 1 FROM runs target JOIN delegations owner ON owner.bound_run_id=target.id
          WHERE target.id=f.target_run_id AND target.id=a.run_id AND owner.bound_attempt_id=a.id
            AND target.thread_id=d.child_thread_id AND owner.child_thread_id=d.child_thread_id
            AND owner.parent_thread_id=d.parent_thread_id
            AND f.delivery_mode='steer' AND f.status='dispatched' AND b.input_id=f.id
            AND target.finished_at IS NOT NULL AND b.finished_at=target.finished_at AND b.status=target.status
            AND owner.settled_at IS NOT NULL AND d.settled_at IS NOT NULL
            AND owner.status IN ('completed','failed','child_exited','interrupted','cancelled')
            AND d.status=CASE WHEN owner.status IN ('completed','failed') THEN owner.status ELSE 'interrupted' END
        ))
      OR (d.status IN ('queued','awaiting_restart_continuation') AND b.id IS NULL AND f.id IS NULL)
  )
  AND NOT EXISTS (SELECT 1 FROM deliverable_responsibilities r LEFT JOIN threads t ON t.id=r.owner_thread_id WHERE r.status='active' AND t.id IS NULL)
  AND NOT EXISTS (
    SELECT 1 FROM deliverable_associations a
    LEFT JOIN deliverable_responsibilities r USING(deliverable_ref)
    WHERE r.version IS NULL OR a.deliverable_version > r.version
      OR (a.entity_kind='input' AND NOT EXISTS (SELECT 1 FROM thread_inputs WHERE id=a.entity_id))
      OR (a.entity_kind='delegation' AND NOT EXISTS (SELECT 1 FROM delegations WHERE id=a.entity_id))
  )
  AND NOT EXISTS (
    SELECT 1 FROM thread_inputs i LEFT JOIN runs r ON r.id=i.continuation_json->>'sourceRunId'
    WHERE i.source_kind='continuation' AND i.status='queued' AND r.thread_id IS NOT i.thread_id
  );
--> statement-breakpoint

-- Walk from each explicit binding to its descendants. A direct binding cuts inheritance.
CREATE TEMP TABLE lineage AS
SELECT 'input' AS parent_kind, r.input_id AS parent_id, 'delegation' AS kind, d.id AS id
FROM delegations d JOIN runs r ON r.id=d.parent_run_id
UNION
SELECT 'delegation', d.id, 'input', i.id FROM delegations d JOIN thread_inputs i ON i.id=d.follow_up_input_id
UNION
SELECT 'delegation', d.id, 'input', r.input_id FROM delegations d JOIN runs r ON r.id=d.bound_run_id
UNION
SELECT CASE WHEN d.id IS NULL THEN 'input' ELSE 'delegation' END, coalesce(d.id,r.input_id), 'input', i.id
FROM thread_inputs i JOIN runs r ON r.id=i.continuation_json->>'sourceRunId'
LEFT JOIN delegations d ON d.bound_run_id=r.id
WHERE NOT EXISTS (SELECT 1 FROM delegations x LEFT JOIN runs b ON b.id=x.bound_run_id
                  WHERE x.follow_up_input_id=i.id OR b.input_id=i.id);
--> statement-breakpoint

CREATE TEMP TABLE binding AS
WITH RECURSIVE inherited(kind,id,ref,ver) AS (
  SELECT entity_kind,entity_id,deliverable_ref,deliverable_version FROM deliverable_associations
  UNION
  SELECT l.kind,l.id,b.ref,b.ver FROM inherited b JOIN lineage l ON l.parent_kind=b.kind AND l.parent_id=b.id
  WHERE NOT EXISTS (SELECT 1 FROM deliverable_associations a WHERE a.entity_kind=l.kind AND a.entity_id=l.id)
)
SELECT b.*, r.status!='active' OR r.version!=b.ver OR r.owner_thread_id IS NOT
  CASE WHEN b.kind='delegation' THEN d.parent_thread_id WHEN t.read_only THEN t.parent_thread_id ELSE t.id END AS stale
FROM inherited b JOIN deliverable_responsibilities r ON r.deliverable_ref=b.ref
LEFT JOIN delegations d ON b.kind='delegation' AND d.id=b.id
LEFT JOIN thread_inputs i ON b.kind='input' AND i.id=b.id
LEFT JOIN threads t ON t.id=i.thread_id;
--> statement-breakpoint
INSERT INTO cutover_guard SELECT 1, NOT EXISTS (SELECT 1 FROM binding GROUP BY kind,id HAVING count(*)>1);
--> statement-breakpoint

CREATE TEMP TABLE batch AS
SELECT i.id AS input_id, j.key AS position, j.value AS meta, d.id, d.status, d.runtime_mode,
  d.short_handle || coalesce(' (' || coalesce(nullif(trim(d.title),''),nullif(trim(d.role),'')) || ')','') AS handle,
  coalesce(b.stale,0) AS stale
FROM thread_inputs i LEFT JOIN json_each(i.delegation_meta_json) j
LEFT JOIN delegations d ON d.id=j.value->>'delegationId' AND d.parent_thread_id=i.thread_id
  AND d.notified_input_id=i.id AND d.bound_run_id IS j.value->>'boundRunId'
  AND d.bound_attempt_id IS j.value->>'boundAttemptId'
LEFT JOIN binding b ON b.kind='delegation' AND b.id=d.id
-- Only batches affected by retirement need reconstruction. Legacy v9 pointers
-- may have no surviving delegation row and must otherwise remain unchanged.
WHERE i.status='queued' AND i.source_kind='delegation_result'
  AND EXISTS (SELECT 1 FROM json_each(i.delegation_meta_json) member
    JOIN binding bound ON bound.kind='delegation' AND bound.id=member.value->>'delegationId');
--> statement-breakpoint
INSERT INTO cutover_guard SELECT 1, NOT EXISTS (SELECT 1 FROM batch WHERE id IS NULL);
--> statement-breakpoint

CREATE TEMP TABLE withdrawn AS
SELECT b.id FROM binding b JOIN thread_inputs i ON i.id=b.id
LEFT JOIN runs r ON r.input_id=i.id
WHERE b.kind='input' AND b.stale AND coalesce(r.first_context_json->>'$.policy.runtimeMode',i.policy_json->>'runtimeMode','')!='read-only'
UNION SELECT input_id FROM batch GROUP BY input_id HAVING min(stale)=1;
--> statement-breakpoint

UPDATE delegation_history SET ended_at=strftime('%FT%H:%M:%fZ','now'), reason='transferred'
WHERE ended_at IS NULL AND claimed_at IS NULL AND (input_id,delegation_id) IN
  (SELECT input_id,id FROM batch WHERE stale);
--> statement-breakpoint
UPDATE delegations SET notified_input_id=NULL WHERE id IN (SELECT id FROM batch WHERE stale);
--> statement-breakpoint
UPDATE thread_inputs SET (delegation_id,delegation_meta_json,prompt,updated_at)=(
  SELECT json_extract(json_group_array(json(meta) ORDER BY position),'$[0].delegationId'),
    json_group_array(json(meta) ORDER BY position),
    group_concat(CASE WHEN status='blocked' THEN handle || ': 子成员提问，请用 agent_ps 查看，普通问题可用 agent_answer 回答。'
      ELSE '[' || runtime_mode || '] ' || handle || ': ' || status END,char(10) ORDER BY position),
    strftime('%FT%H:%M:%fZ','now')
  FROM batch WHERE input_id=thread_inputs.id AND NOT stale
) WHERE id IN (SELECT input_id FROM batch GROUP BY input_id HAVING min(stale)=0 AND max(stale)=1);
--> statement-breakpoint
UPDATE thread_inputs SET status='cancelled',updated_at=strftime('%FT%H:%M:%fZ','now')
WHERE (status='queued' OR id IN (SELECT input_id FROM runs WHERE status='queued')) AND id IN (SELECT id FROM withdrawn);
--> statement-breakpoint
UPDATE runs SET status='cancelled',finished_at=strftime('%FT%H:%M:%fZ','now')
WHERE status='queued' AND input_id IN (SELECT id FROM withdrawn);
--> statement-breakpoint
UPDATE delegations SET status='cancelled',cleanup_state='done',settled_at=strftime('%FT%H:%M:%fZ','now'),updated_at=strftime('%FT%H:%M:%fZ','now')
WHERE runtime_mode!='read-only' AND status IN ('queued','awaiting_restart_continuation') AND id IN (SELECT id FROM binding WHERE kind='delegation' AND stale);
--> statement-breakpoint

-- Offline evidence only: no live owner, grant, or board projection.
CREATE TABLE retired_receipts (receipt TEXT NOT NULL);
--> statement-breakpoint
INSERT INTO retired_receipts SELECT json_object(
  'id',h.id,'ref',h.deliverable_ref,'version',h.version,'action',h.action,'from',h.from_thread_id,'to',h.to_thread_id,
  'authorizationInputId',h.authorization_input_id,'basis',h.authorization_basis,'operator',h.operator,
  'baseline',h.candidate_baseline_json,'evidence',h.evidence_refs_json,'requestKey',h.request_key,
  'payloadHash',h.payload_hash,'createdAt',h.created_at,'projectId',r.project_id,
  'bindings',(SELECT json_group_array(json_object('kind',entity_kind,'id',entity_id,'version',deliverable_version,'at',created_at))
    FROM deliverable_associations a WHERE a.deliverable_ref=h.deliverable_ref AND (a.deliverable_version=h.version OR (a.deliverable_version=1 AND h.version=2)))
) FROM responsibility_handoffs h JOIN deliverable_responsibilities r USING(deliverable_ref) ORDER BY h.deliverable_ref,h.version;
--> statement-breakpoint
INSERT INTO retired_receipts SELECT json_object(
  'kind','board_review','rootId',root_id,'cursor',cursor,'blockId',block_id,
  'revision',revision,'authorThreadId',author_thread_id,'checkedThrough',json(checked_through))
FROM board_revisions WHERE json(checked_through) <> '[]';
--> statement-breakpoint
ALTER TABLE board_revisions DROP COLUMN checked_through;
--> statement-breakpoint
CREATE TRIGGER retired_receipts_no_insert BEFORE INSERT ON retired_receipts
BEGIN SELECT RAISE(ABORT,'read-only historical evidence'); END;
--> statement-breakpoint
CREATE TRIGGER retired_receipts_no_update BEFORE UPDATE ON retired_receipts
BEGIN SELECT RAISE(ABORT,'read-only historical evidence'); END;
--> statement-breakpoint
CREATE TRIGGER retired_receipts_no_delete BEFORE DELETE ON retired_receipts
BEGIN SELECT RAISE(ABORT,'read-only historical evidence'); END;
--> statement-breakpoint
DROP TABLE withdrawn;
--> statement-breakpoint
DROP TABLE batch;
--> statement-breakpoint
DROP TABLE binding;
--> statement-breakpoint
DROP TABLE lineage;
--> statement-breakpoint
DROP TABLE cutover_guard;
--> statement-breakpoint
DROP INDEX `deliverable_associations_ref`;--> statement-breakpoint
DROP INDEX `deliverable_responsibilities_owner`;--> statement-breakpoint
DROP INDEX `deliverable_responsibilities_project`;--> statement-breakpoint
DROP INDEX `responsibility_handoff_request`;--> statement-breakpoint
DROP INDEX `responsibility_handoff_version`;--> statement-breakpoint
DROP TABLE `deliverable_associations`;--> statement-breakpoint
DROP TABLE `responsibility_handoffs`;--> statement-breakpoint
DROP TABLE `deliverable_responsibilities`;
--> statement-breakpoint
PRAGMA user_version = 17;
