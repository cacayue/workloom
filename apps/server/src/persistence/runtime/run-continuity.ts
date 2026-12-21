import type { DatabaseSync, SQLOutputValue } from "node:sqlite";
import { isDeepStrictEqual } from "node:util";

type Row = Record<string, SQLOutputValue>;

export function deliveryFacts(inputs: Row[], runs: Row[], attempts: Row[], gaps: Set<string>) {
  const byInput = new Map(runs.map(r => [r.input_id, r.id]));
  const active = new Map<SQLOutputValue | undefined, Row>();
  for (const attempt of attempts) {
    if (!active.get(attempt.run_id)?.observed) active.set(attempt.run_id, attempt);
    if (attempt.anchor_version !== 1) gaps.add("attempt_anchor_incomplete");
  }
  for (const input of inputs) {
    const run = byInput.get(input.id);
    const attempt = active.get(run);
    const steer = input.delivery_mode === "steer";
    if (input.anchor_version !== 1) gaps.add("input_anchor_incomplete");
    input.delivery = input.uncertain ? "unknown"
      : input.status === "cancelled" ? steer ? "rejected" : "withdrawn"
      : input.status === "queued" ? input.target_run_id ? "unknown" : "queued"
      : !run ? steer ? "delivered" : "unknown"
      : !attempt ? "notSent" : attempt.dispatch_kind !== "possiblyDelivered" ? attempt.dispatch_kind!
      : attempt.observed ? "delivered" : "unknown";
    input.delivery_seq = input.delivery === "delivered" ? (run ? attempt?.dispatch_seq : input.steer_seq) ?? null : null;
  }
}

// Only compare the stored selection and policy. Neither is part of the query response.
export function continuityFacts(db: DatabaseSync, owner: string, runs: Row[], whole: boolean, gaps: Set<string>) {
  const ids = new Set(runs.map(r => r.id));
  const changes: Row[] = [];
  let previous: Row | undefined;
  for (const row of db.prepare(`SELECT id, CASE WHEN json_valid(first_context_json) THEN
    json_extract(first_context_json,'$.selection','$.policy') END config
    FROM runs WHERE thread_id=? ORDER BY created_at,rowid`).iterate(owner)) {
    if (ids.has(row.id)) {
      if (!row.config || row.config === "[null,null]") gaps.add("selection_unknown");
      else if (previous?.config && previous.config !== "[null,null]" &&
        !isDeepStrictEqual(JSON.parse(String(previous.config)), JSON.parse(String(row.config)))) {
        changes.push({ id: row.id!, previous_run_id: previous.id!, marker_kind: "selection_changed" });
      }
    }
    previous = row;
  }
  const facts: Row[] = [];
  for (const row of db.prepare(`SELECT seq,version,created_at,
    CASE WHEN json_valid(basis_json) THEN json_extract(basis_json,'$.marker.markerKind','$.marker.runId',
      '$.marker.attemptId','$.marker.materialMode','$.marker.sessionReused','$.marker.coveredThroughInputId',
      '$.marker.previousRunId','$.marker.phase','$.basis.version','$.basis.compactionSeq',
      '$.basis.nonContiguousDeliveredIds') END fields
    FROM continuity_facts WHERE thread_id=? ORDER BY seq`).iterate(owner)) {
    if (!row.fields || (row.version !== 0 && row.version !== 1)) { gaps.add("unsupported_continuity"); continue; }
    const [kind, run, attempt, mode, reused, covered, prior, phase, version, compact, extra] = JSON.parse(String(row.fields));
    if (!whole && !ids.has(run)) continue;
    if (row.version === 0) gaps.add("legacy_continuity");
    const fact: Row = { seq: row.seq!, version: row.version, created_at: row.created_at!,
      run_id: typeof run === "string" ? run : null, attempt_id: typeof attempt === "string" ? attempt : null };
    if (kind === "context_handoff") {
      if (!["continue","delta","rebuild"].includes(mode) || typeof reused !== "boolean" || version !== 1)
        gaps.add("handoff_incomplete");
      fact.material_mode = ["continue","delta","rebuild"].includes(mode) ? mode : null;
      fact.session_reused = typeof reused === "boolean" ? Number(reused) : null;
      fact.covered_through_input_id = typeof covered === "string" ? covered : null;
      fact.previous_run_id = typeof prior === "string" ? prior : null;
      fact.compaction_seq = version === 1 && Number.isSafeInteger(compact) ? compact : null;
      fact.non_contiguous_count = version === 1 && Array.isArray(extra) ? extra.length : null;
    } else if (kind === "context_compaction") {
      fact.phase = ["started","completed","failed","cancelled"].includes(phase) ? phase : null;
      if (!fact.phase) gaps.add("compaction_incomplete");
    } else if (!["responsibility_handoff","late_delegation_notice","stale_responsibility_blocked"].includes(kind)) {
      gaps.add("unsupported_continuity");
      continue;
    }
    fact.marker_kind = kind;
    facts.push(fact);
  }
  return { changes, facts };
}
