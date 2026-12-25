import { steerExecution } from "./steer-execution.ts";
import { drizzle } from "drizzle-orm/node-sqlite";
import { eq } from "drizzle-orm";
import { usageObservations } from "./schema.ts";
import { calculateUsage } from "./usage-calculation.ts";
import { DELEGATION_RESULT_DISPOSITIONS } from "@workloom/contracts";
import type { DatabaseSync, SQLOutputValue } from "node:sqlite";

type Row = Record<string, SQLOutputValue>;
type Entry = { key: string; fact: Row };

function elapsed(start: SQLOutputValue | undefined, end: SQLOutputValue | undefined) {
  if (typeof start !== "string" || typeof end !== "string") return null;
  const ms = Date.parse(end) - Date.parse(start);
  return ms >= 0 ? ms : null;
}

// A claimed batch may have several sources. Account for the execution once,
// not once per source or per read. A steer also shares its target's Attempt.
function executionFacts(db: DatabaseSync, ids: Set<string>, gaps: Set<string>): Entry[] {
  const runs = db.prepare(`SELECT id,thread_id,status,started_at,finished_at FROM runs
    WHERE id IN (SELECT value FROM json_each(?)) ORDER BY id`).all(JSON.stringify([...ids]));
  const local = drizzle({ client: db });
  const attempts = db.prepare("SELECT id FROM attempts WHERE run_id=?");
  return runs.map(run => {
    const samples = attempts.all(String(run.id)).map(({ id }) => {
      const facts = local.select().from(usageObservations).where(eq(usageObservations.attemptId, String(id)))
        .orderBy(usageObservations.id).all();
      return facts.length ? calculateUsage(facts) : null;
    });
    const known = samples.flatMap(sample => sample?.totalTokens ?? []);
    const total = known.length ? known.reduce((sum, tokens) => sum + tokens) : null;
    const partial = known.length < samples.length || samples.some(s => s?.usage.status === "partial");
    if (samples.length && !known.length) gaps.add("unsupported_usage");
    return { key: "collaborationRun:" + run.id, fact: {
      ...run, elapsed_ms: elapsed(run.started_at, run.finished_at), attempt_count: samples.length,
      total_tokens: total, usage_status: total === null ? "unknown" : partial ? "partial" : "known",
    } };
  });
}

// The caller has rechecked both endpoints. Never expand a batch to other
// delegations here: a shared notification does not grant access to siblings.
export function collaborationFacts(db: DatabaseSync, members: readonly Row[], gaps: Set<string>, anchors: Map<string, string>) {
  const entries: Entry[] = [];
  if (!members.length) return entries;
  const executions = new Set<string>();
  const links = db.prepare(`SELECT d.id,d.parent_thread_id,d.child_thread_id,d.parent_run_id,
      d.bound_run_id,d.bound_attempt_id,d.follow_up_input_id,d.status,d.history_version,d.settled_at,
      coalesce(execution.id,child.id) execution_run_id
    FROM delegations d
    JOIN runs parent ON parent.id=d.parent_run_id AND parent.thread_id=d.parent_thread_id
    LEFT JOIN runs child ON child.id=d.bound_run_id AND child.thread_id=d.child_thread_id
    LEFT JOIN attempts a ON a.id=d.bound_attempt_id
    LEFT JOIN runs execution ON execution.id=a.run_id AND execution.thread_id=d.child_thread_id
    LEFT JOIN thread_inputs f ON f.id=d.follow_up_input_id AND f.thread_id=d.child_thread_id
    WHERE d.id IN (SELECT value FROM json_each(?)) AND d.bound_run_id IS child.id
      AND d.follow_up_input_id IS f.id AND (d.bound_attempt_id IS NULL OR execution.id=child.id OR execution.id=(${steerExecution}))
    ORDER BY d.id`).all(JSON.stringify(members.map(m => m.id)));
  if (links.length !== members.length) gaps.add("collaboration_incomplete");
  const history = db.prepare(`SELECT h.seq,h.version,h.read_key,h.delegation_id,h.bound_run_id,h.bound_attempt_id,
      h.kind,h.at,h.parent_run_id,h.parent_attempt_id,h.input_id,h.claimed_at,h.ended_at,h.reason,
      CASE WHEN h.claimed_at IS NOT NULL AND p.input_id=i.id THEN p.id END wake_run_id,
      coalesce(execution.id,c.id) execution_run_id,
      h.parent_run_id IS p.id AND h.parent_attempt_id IS pa.id AND h.input_id IS i.id
        AND h.bound_run_id IS c.id AND (h.bound_attempt_id IS NULL OR execution.id=c.id OR
          (h.bound_run_id=d.bound_run_id AND h.bound_attempt_id=d.bound_attempt_id AND execution.id=(${steerExecution}))) valid
    FROM delegation_history h JOIN delegations d ON d.id=h.delegation_id
    LEFT JOIN runs p ON p.id=h.parent_run_id AND p.thread_id=d.parent_thread_id
    LEFT JOIN attempts pa ON pa.id=h.parent_attempt_id AND pa.run_id=p.id
    LEFT JOIN thread_inputs i ON i.id=h.input_id AND i.thread_id=d.parent_thread_id AND i.source_kind='delegation_result'
    LEFT JOIN runs c ON c.id=h.bound_run_id AND c.thread_id=d.child_thread_id
    LEFT JOIN attempts a ON a.id=h.bound_attempt_id
    LEFT JOIN runs execution ON execution.id=a.run_id AND execution.thread_id=d.child_thread_id
    WHERE h.delegation_id=? ORDER BY h.seq`);
  // The audit's run_id falls back to the member Run for a human action.
  // Only an explicit recordedByRunId identifies an acting parent Run.
  const dispositions = db.prepare(`SELECT e.id,e.delegation_id,e.created_at,e.attempt_id bound_attempt_id,
      CASE WHEN json_valid(e.payload_json) THEN json_extract(e.payload_json,'$.disposition') END disposition,
      p.id recorded_by_run_id
    FROM delegation_audit_events e JOIN delegations d ON d.id=e.delegation_id
    LEFT JOIN runs p ON p.thread_id=d.parent_thread_id AND p.id=e.run_id AND
      p.id=CASE WHEN json_valid(e.payload_json) THEN json_extract(e.payload_json,'$.recordedByRunId') END
    WHERE e.delegation_id=? AND e.event_kind='result_disposition' AND e.attempt_id IS d.bound_attempt_id
    ORDER BY e.created_at,e.rowid`);

  for (const link of links) {
    executions.add(String(link.parent_run_id));
    if (link.execution_run_id) executions.add(String(link.execution_run_id));
    let complete = link.history_version === 1;
    if (!complete) gaps.add("unknown_before_upgrade");
    let reads = 0;
    let consumptions = 0;
    const related: Entry[] = [];
    for (const { read_key, valid, ...h } of history.all(String(link.id))) {
      if (h.version !== 1 || !["question", "result", "read", "consume"].includes(String(h.kind))) {
        complete = false;
        gaps.add("unsupported_history");
        continue;
      }
      const action = h.kind === "read" || h.kind === "consume";
      if (!valid || (action ? !h.parent_run_id : !h.input_id) || (h.claimed_at && !h.wake_run_id)) {
        complete = false;
        gaps.add("collaboration_incomplete");
        continue;
      }
      if (h.execution_run_id) executions.add(String(h.execution_run_id));
      if (h.parent_run_id) executions.add(String(h.parent_run_id));
      if (h.bound_run_id === link.bound_run_id && h.bound_attempt_id === link.bound_attempt_id) {
        if (h.kind === "read") reads++;
        if (h.kind === "consume") consumptions++;
      }
      const key = "history:" + h.seq;
      anchors.set(key, JSON.stringify([link.id, read_key, h.at, h.kind, h.bound_run_id, h.bound_attempt_id,
        h.input_id, h.parent_attempt_id, action ? h.parent_run_id : null, h.execution_run_id]));
      related.push({ key, fact: { ...h, wait_ms: action ? null : elapsed(h.at, h.ended_at) } });
    }
    link.read_count = complete && link.settled_at ? reads : null;
    link.consume_count = complete && link.settled_at ? consumptions : null;
    link.disposition = null;
    for (const fact of dispositions.all(String(link.id))) {
      if (!DELEGATION_RESULT_DISPOSITIONS.some(value => value === fact.disposition)) {
        gaps.add("unsupported_disposition");
        link.disposition = null;
        continue;
      }
      if (fact.recorded_by_run_id) executions.add(String(fact.recorded_by_run_id));
      link.disposition = fact.disposition!;
      related.push({ key: "disposition:" + fact.id, fact });
    }
    entries.push({ key: "delegation:" + link.id, fact: link }, ...related);
  }
  return entries.concat(executionFacts(db, executions, gaps));
}
