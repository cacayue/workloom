ALTER TABLE `agent_presets` ADD `runtime_mode` text;
--> statement-breakpoint
ALTER TABLE `agent_presets` ADD `runtime_mode_reselection_required` integer DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE `runs` ADD `continuation_runtime_mode` text;
--> statement-breakpoint
-- Classify against the owning instance, not the model or a discovered placeholder.
WITH preset_drivers AS MATERIALIZED (
  SELECT p.id, permission_migration_driver(p.instance_id, 'preset', p.id,
    (SELECT CASE WHEN count(DISTINCT f.driver) > 1 THEN 'conflict' ELSE min(f.driver) END
     FROM fork_intents f WHERE f.instance_id = p.instance_id), 0) AS driver
  FROM agent_presets p
)
UPDATE agent_presets AS p
SET runtime_mode = CASE WHEN d.driver = 'antigravity' AND p.inherit_turn_grant = 0
    THEN 'approval-required' ELSE NULL END,
    runtime_mode_reselection_required = d.driver IS NULL
FROM preset_drivers d WHERE d.id = p.id;
--> statement-breakpoint
-- Future consumers of a stored Run: restart, an unsettled thread's latest
-- run/user turn, and the original parent/current bound member of a delegation.
CREATE TEMP TABLE permission_run_modes AS
WITH candidates(id) AS (
  SELECT id FROM runs WHERE status IN ('queued', 'running')
  UNION
  SELECT (SELECT r.id FROM runs r WHERE r.thread_id = t.id AND r.rewound_at IS NULL
          ORDER BY r.created_at DESC, r.rowid DESC LIMIT 1)
    FROM threads t WHERE t.archived_at IS NULL AND t.settled_at IS NULL
  UNION
  SELECT (SELECT r.id FROM runs r JOIN thread_inputs i ON i.id = r.input_id
          WHERE r.thread_id = t.id AND i.source_kind = 'user'
          ORDER BY r.created_at DESC, r.rowid DESC LIMIT 1)
    FROM threads t WHERE t.archived_at IS NULL AND t.settled_at IS NULL
  UNION
  SELECT d.parent_run_id FROM delegations d JOIN threads t ON t.id = d.child_thread_id
    WHERE t.archived_at IS NULL AND t.settled_at IS NULL
  UNION
  SELECT d.bound_run_id FROM delegations d JOIN threads t ON t.id = d.child_thread_id
    WHERE t.archived_at IS NULL AND t.settled_at IS NULL
)
SELECT r.id, permission_migration_driver(
  json_extract(r.first_context_json, '$.selection.instanceId'), 'run', r.id,
  (SELECT CASE WHEN count(DISTINCT f.driver) > 1 THEN 'conflict' ELSE min(f.driver) END
     FROM fork_intents f WHERE f.run_id = r.id), c.id IS NOT NULL
) AS driver,
  json_extract(r.first_context_json, '$.policy.fullAccessPolicy') IS NOT 'turn' AS needs_approval
FROM runs r LEFT JOIN candidates c ON r.id = c.id
WHERE json_extract(r.first_context_json, '$.policy.runtimeMode') = 'full-access';
--> statement-breakpoint
-- Keep historical firstContext and events byte-for-byte; only future decisions
-- read the continuation override. A never-started queued Run can be converted in place.
UPDATE runs SET continuation_runtime_mode = 'approval-required'
WHERE status <> 'queued' AND id IN (SELECT id FROM permission_run_modes WHERE driver = 'antigravity' AND needs_approval);
--> statement-breakpoint
-- Inactive history with no identity can still be read. Reopening, rewinding
-- or following up must not turn it into a new authorization.
UPDATE runs SET continuation_runtime_mode = 'blocked'
WHERE id IN (SELECT id FROM permission_run_modes WHERE driver IS NULL);
--> statement-breakpoint
UPDATE runs SET first_context_json = json_set(
  first_context_json, '$.policy.runtimeMode', 'approval-required'
)
WHERE status = 'queued' AND id IN (SELECT id FROM permission_run_modes WHERE driver = 'antigravity' AND needs_approval);
--> statement-breakpoint
UPDATE runs SET first_context_json = json_set(
  first_context_json, '$.policy.maxRuntimeMode', 'approval-required'
)
WHERE status = 'queued' AND id IN (SELECT id FROM permission_run_modes WHERE driver = 'antigravity' AND needs_approval)
  AND json_extract(first_context_json, '$.policy.maxRuntimeMode') IN ('full-access', 'auto', 'auto-accept-edits');
--> statement-breakpoint
UPDATE runs SET first_context_json = json_remove(first_context_json, '$.policy.fullAccessPolicy')
WHERE status = 'queued' AND json_type(first_context_json, '$.policy.fullAccessPolicy') IS NOT NULL;
--> statement-breakpoint
CREATE TEMP TABLE permission_input_modes AS
SELECT i.id, permission_migration_driver(
  coalesce((SELECT json_extract(r.first_context_json, '$.selection.instanceId')
            FROM runs r WHERE r.input_id = i.id AND r.status = 'queued'),
           json_extract(i.selection_json, '$.instanceId')), 'input', i.id, NULL, 1
) AS driver,
  json_extract(i.policy_json, '$.fullAccessPolicy') IS NOT 'turn' AS needs_approval
FROM thread_inputs i
WHERE i.status = 'queued' AND json_extract(i.policy_json, '$.runtimeMode') = 'full-access';
--> statement-breakpoint
UPDATE thread_inputs SET policy_json = json_set(policy_json, '$.runtimeMode', 'approval-required')
WHERE id IN (SELECT id FROM permission_input_modes WHERE driver = 'antigravity' AND needs_approval);
--> statement-breakpoint
UPDATE thread_inputs SET policy_json = json_remove(policy_json, '$.fullAccessPolicy')
WHERE status = 'queued' AND json_type(policy_json, '$.fullAccessPolicy') IS NOT NULL;
--> statement-breakpoint
-- The active member row is part of queue admission/recovery; settled delegation
-- and audit records still describe the original execution.
UPDATE delegations SET runtime_mode = 'approval-required'
WHERE settled_at IS NULL AND runtime_mode = 'full-access'
  AND status IN ('queued', 'starting', 'running', 'blocked', 'recovering', 'awaiting_restart_continuation')
  AND (bound_run_id IN (SELECT id FROM permission_run_modes WHERE driver = 'antigravity' AND needs_approval)
    OR (bound_run_id IS NULL AND follow_up_input_id IN (
      SELECT id FROM thread_inputs WHERE status = 'queued'
        AND json_extract(policy_json, '$.runtimeMode') = 'approval-required'
    )));
--> statement-breakpoint
DROP TABLE permission_input_modes;
--> statement-breakpoint
DROP TABLE permission_run_modes;
--> statement-breakpoint
ALTER TABLE agent_presets DROP COLUMN inherit_turn_grant;
