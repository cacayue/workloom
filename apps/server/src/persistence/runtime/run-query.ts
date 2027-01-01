import { LOCAL_COMMAND_SCOPE, runDetailsPageSchema, type ThreadId } from "@workloom/contracts";
import { randomUUID } from "node:crypto";
import type { DatabaseSync, SQLOutputValue } from "node:sqlite";
import { projectMeasurements } from "../../shared/run-projection.ts";
import type { RunDetailsQuery, RunDetailsPage } from "@workloom/contracts";
import type { RunDetailsReader } from "../../shared/ports/run-details.ts";
import { RuntimeError } from "../../shared/runtime-errors.ts";
import { databaseMeasurements } from "../host-measurement.ts";
import { collaborationFacts } from "./run-collaboration.ts";
import { continuityFacts, deliveryFacts } from "./run-continuity.ts";
import { readMeasurements, rejectionOwner, transportMeasurements } from "../measurement-reader.ts";

export type Authorize = {
  (scope: string, threadId: ThreadId): void | Promise<void>;
  // Mutable policies must supply a synchronous view valid through the current JS turn.
  isCurrent?: (scope: string, threadId: ThreadId) => boolean;
  // Mutable policies publish revocations even when no read is in flight.
  subscribeRevocations?: (notify: (ids: readonly ThreadId[]) => void) => () => void;
};
type Row = Record<string, SQLOutputValue>;
type Entry = { key: string; fact: Row } | ReturnType<typeof projectMeasurements>["events"][number];
const scope = LOCAL_COMMAND_SCOPE;

function denied(): never { throw new RuntimeError("Run:NotFound"); }

// Creating a thread later cannot grant access to earlier failed launches,
// even when a retry used the same command. Suppress the entire failed request.
function restrictRejections(rows: ReturnType<typeof readMeasurements>["rows"], owner: string, command?: string) {
  const hidden = new Set<string>();
  const refusals: Entry[] = [];
  for (const { point } of rows) {
    if (point.source !== "runtime" || point.stage !== "rejected" || point.threadId !== owner) continue;
    if (point.operation === "send" && point.reason !== "Thread:NotFound") continue;
    hidden.add(point.requestId);
    if (command && point.commandId === command && point.operation === "launch" && point.edge === "point" &&
        !point.inputId && !point.runId && !point.attemptId && point.reason) {
      refusals.push({ key: "rejection:" + point.eventId,
        fact: { stage: point.stage, reason: point.reason, observed_at_ms: point.receivedAtMs } });
    }
  }
  return { refusals, visible: rows.filter(({ point }) => !hidden.has(point.requestId)) };
}

type Pending = (threadId: ThreadId) => { attemptId: string | undefined; kind: "approval" | "user_input" }[];

type RunAccess = { kind: "local" } | { kind: "agent"; reader: RunDetailsReader };
type QueryFacts = (access: RunAccess, query: RunDetailsQuery) => Promise<RunDetailsPage>;

export function createRunQuery(db: DatabaseSync, authorize: Authorize, directory?: string, pending?: Pending): QueryFacts {
  const all = (sql: string, ...args: string[]) => db.prepare(sql).all(...args);
  async function authorizeObject(id: string) {
    try { await authorize(scope, id as ThreadId); }
    catch { denied(); }
  }
  function current(id: string) {
    try { return !authorize.isCurrent || authorize.isCurrent(scope, id as ThreadId) === true; }
    catch { return false; }
  }
  const cache = new Map<string, { expiry: NodeJS.Timeout; target: string; entries: Map<string, string>; pending: string[]; anchors: Map<string, string>; seq: number }>();
  return async function queryRunDetails(access, { by, id, cursor, limit = 100 }) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw new RangeError("Invalid page size");
    // A rejected command may have no receipt. Settle prior refusals before
    // resolving its owner, then authorize against the current state as usual.
    const settling = by === "command" && databaseMeasurements.get(db)?.waitForRejections();
    if (settling) await settling;
    function locate() {
      const receipt = by === "command" ? all("SELECT thread_id,input_id FROM command_receipts WHERE scope=? AND command_id=?", scope, id)[0] : undefined;
      const owner = by === "thread" ? id : by === "command" ? receipt?.thread_id ?? rejectionOwner(directory, id, Date.now())
        : by === "input" ? all("SELECT thread_id FROM thread_inputs WHERE id=?", id)[0]?.thread_id
        : by === "run" ? all("SELECT thread_id FROM runs WHERE id=?", id)[0]?.thread_id : undefined;
      if (typeof owner !== "string" || all("SELECT 1 FROM conversation_deletions WHERE thread_id=?", owner).length) denied();
      const exists = all("SELECT id FROM threads WHERE id=?", owner).length > 0;
      if (!exists && (by !== "command" || receipt)) denied();
      return { owner, exists, input: by === "input" ? id : receipt?.input_id };
    }
    const { owner, input, exists } = locate();
    if (access.kind === "agent") {
      const { reader } = access;
      if (!exists || !reader.canRead(owner)) denied();
      if (owner !== reader.threadId) await authorizeObject(reader.threadId);
    }
    await authorizeObject(owner);
    // A launch can fail before the thread exists. The Host has one local principal;
    // authorize the original target, then return only the exact command's rejection.
    if (!exists) {
      const latest = locate();
      if (latest.exists || latest.owner !== owner || !current(owner)) denied();
      const { rows, expires } = readMeasurements(directory, Date.now(), {
        thread: owner, whole: false, commands: [id], inputs: [], runs: [], attempts: [],
      });
      const { refusals } = restrictRejections(rows, owner, id);
      if (!refusals.length) denied();
      return paginate(JSON.stringify(["launch_rejection", id, owner]), refusals, new Map(), 0, [], new Set(),
        expires, projectMeasurements([]), []);
    }
    // Resolve membership with keys only. After the last await, verify it again before reading details.
    const membership = () => all(`WITH selected AS (
        SELECT id FROM runs WHERE thread_id=? AND (id=? OR input_id=? OR id IN
          (SELECT target_run_id FROM thread_inputs WHERE thread_id=? AND id=?))
      ) SELECT id,parent_thread_id,child_thread_id FROM delegations d
      WHERE NOT EXISTS (SELECT 1 FROM conversation_deletions WHERE thread_id IN (d.parent_thread_id, d.child_thread_id))
        AND (parent_thread_id=? OR child_thread_id=?) AND (?='thread' OR
        parent_run_id IN selected OR bound_run_id IN selected OR follow_up_input_id=? OR EXISTS (
          SELECT 1 FROM delegation_history h WHERE h.delegation_id=d.id AND
          (h.parent_run_id IN selected OR h.bound_run_id IN selected OR h.input_id=? OR
            h.input_id IN (SELECT input_id FROM runs WHERE id IN selected))) OR EXISTS (
          SELECT 1 FROM delegation_audit_events a WHERE a.delegation_id=d.id AND
            a.event_kind='result_disposition' AND a.run_id IN selected))
      ORDER BY id`, owner, by === "run" ? id : "", String(input ?? ""), owner, String(input ?? ""),
      owner, owner, by, String(input ?? ""), String(input ?? ""))
      .filter(link => access.kind === "local" || access.reader.canRead(otherThread(link)));
    function otherThread(link: Row) {
      return String(link.parent_thread_id === owner ? link.child_thread_id : link.parent_thread_id);
    }
    const topology = membership();
    const candidatesByThread = new Set(topology.map(otherThread));
    const related = new Set<string>();
    const caller = access.kind === "agent" ? access.reader.threadId : owner;
    for (const thread of candidatesByThread) {
      try { await authorize(scope, thread as ThreadId); }
      catch {
        if (thread === caller) denied();
        continue;
      }
      related.add(thread);
    }
    if (candidatesByThread.size) await authorizeObject(owner);
    // Legacy void checks can catch revocation during owner authorization, but
    // cannot establish an atomic snapshot across independently changing grants.
    if (!authorize.isCurrent) {
      if (caller !== owner) await authorizeObject(caller);
      for (const thread of related) {
        if (thread === caller) continue;
        try { await authorize(scope, thread as ThreadId); }
        catch { related.delete(thread); }
      }
    }
    // No await from this point through projection and cursor creation.
    if (!current(owner) || (caller !== owner && !current(caller))) denied();
    for (const thread of related) {
      if (thread !== caller && !current(thread)) related.delete(thread);
      else if (!all("SELECT id FROM threads WHERE id=?", thread).length) denied();
    }
    if (access.kind === "agent") {
      access.reader.recheck();
      if (!access.reader.canRead(owner)) denied();
    }
    const latest = locate();
    if (!latest.exists || latest.owner !== owner || latest.input !== input || JSON.stringify(topology) !== JSON.stringify(membership())) denied();
    const members = topology.filter(link => related.has(otherThread(link)));
    const now = Date.now();
    const inputs = all(`SELECT i.id,i.status,i.source_kind,i.created_at,i.updated_at,i.target_run_id,i.retry_of_input_id,i.delivery_mode,
      CASE WHEN json_valid(i.last_preflight_error_json) THEN json_extract(i.last_preflight_error_json,'$.code')='Runtime:OutcomeUnknown' END uncertain,
      a.version anchor_version,CASE WHEN a.version IN (0,1) THEN a.first_seq END accepted_seq,
      CASE WHEN a.version IN (0,1) THEN a.steer_seq END steer_seq
      FROM thread_inputs i LEFT JOIN continuity_anchors a ON a.thread_id=i.thread_id AND a.kind='inputUpdated'
        AND a.subject_id=i.id WHERE i.thread_id=? ORDER BY i.rowid`, owner);
    const targetRun = inputs.find(i => i.id === input)?.target_run_id;
    const runs = all(`SELECT id,input_id,status,created_at,started_at,finished_at,awaiting_request,
      CASE WHEN json_valid(error_params_json) THEN json_extract(error_params_json,'$.dispatch')='notSent' END not_sent
      FROM runs WHERE thread_id=?`, owner)
      .filter(r => by === "thread" || (by === "run" ? r.id === id : r.input_id === input ||
        targetRun === r.id));
    const runIds = new Set(runs.map(r => r.id));
    const roots = new Set(runs.map(r => r.input_id));
    const selected = inputs.filter(i => by === "thread" || i.id === input || runIds.has(i.target_run_id) || roots.has(i.id));
    const inputIds = new Set(selected.map(i => i.id));
    const commands = all("SELECT command_id,input_id,run_id,created_at FROM command_receipts WHERE thread_id=? AND scope=?", owner, scope)
      .filter(c => inputIds.has(c.input_id));
    const commandIds = new Set(commands.map(c => c.command_id));
    if (by === "command") commandIds.add(id);
    const attempts = all(`SELECT a.id,a.run_id,a.dispatched_at,a.dispatch_kind,a.dispatch_decided_at,a.lost_at,a.loss_reason,
      a.native_outcome,a.native_terminal_observed_at,
      a.provider_turn_id IS NOT NULL observed,c.version anchor_version,CASE WHEN c.version IN (0,1) THEN c.first_seq END dispatch_seq
      FROM attempts a JOIN runs r ON r.id=a.run_id LEFT JOIN continuity_anchors c ON c.thread_id=r.thread_id
      AND c.kind='attemptUpdated' AND c.subject_id=a.id WHERE r.thread_id=? ORDER BY a.rowid`, owner).filter(a => runIds.has(a.run_id));
    const attemptIds = new Set(attempts.map(a => a.id));
    for (const run of runs) {
      if (!run.awaiting_request) continue;
      const requests = (pending?.(owner as ThreadId) ?? []).filter(request =>
        attempts.some(a => a.run_id === run.id && a.id === request.attemptId));
      const kinds = new Set(requests.map(request => request.kind));
      run.wait_kind = kinds.size > 1 ? "both" : requests[0]?.kind ?? "unknown";
      run.wait_attempt_id = requests[0]?.attemptId ?? null;
    }
    const { rows, gaps, expires } = readMeasurements(directory, now, {
      thread: owner, whole: by === "thread", commands: [...commandIds].map(String), inputs: [...inputIds].map(String),
      runs: [...runIds].map(String), attempts: [...attemptIds].map(String),
    });
    deliveryFacts(selected, runs, attempts, gaps);
    const { changes, facts } = continuityFacts(db, owner, runs, by === "thread", gaps);
    const entries: Entry[] = [];
    const add = (kind: string, facts: Row[], key = "id") => {
      for (const fact of facts) entries.push({ key: kind + ":" + String(fact[key]), fact });
    };
    add("command", commands, "command_id");
    add("input", selected);
    add("run", runs);
    add("attempt", attempts);
    add("selection", changes);
    add("continuity", facts, "seq");
    const anchors = new Map<string, string>();
    entries.push(...collaborationFacts(db, members, gaps, anchors));
    const seq = Number(all("SELECT high_water FROM thread_clocks WHERE thread_id=?", owner)[0]?.high_water ?? 0);
    const sync = all(`SELECT seq,event_type,run_id,attempt_id,created_at,
      CASE WHEN event_type='inputUpdated' AND json_valid(payload_json) THEN json_extract(payload_json,'$.input.id') END input_id,
      CASE WHEN event_type='systemMarkerRecorded' AND json_valid(payload_json) THEN json_extract(payload_json,'$.marker.runId') END marker_run_id
      FROM thread_events WHERE thread_id=? ORDER BY seq`, owner);
    if (sync.length !== seq || sync.some((r, i) => r.seq !== i + 1)) gaps.add("sync_gap");
    for (const event of sync) anchors.set("sync:" + String(event.seq), JSON.stringify(event));
    add("sync", sync.filter(r => by === "thread" || runIds.has(r.run_id) || inputIds.has(r.input_id) || runIds.has(r.marker_run_id)), "seq");
    const attemptRuns = new Map(attempts.map(a => [a.id, a.run_id]));
    const commandInputs = new Map(commands.map(c => [c.command_id, c.input_id]));
    const { refusals, visible } = restrictRejections(rows, owner, access.kind === "local" && by === "command" ? id : undefined);
    entries.push(...refusals);
    if (by === "thread") {
      for (const { point } of visible) {
        if (point.source === "runtime" && point.stage === "rejected" && point.threadId === owner && point.commandId)
          commandIds.add(point.commandId);
      }
    }
    const candidates = visible.filter(({ point: p }) => {
      if (p.source !== "runtime" && p.source !== "provider" && p.source !== "desktop") return false;
      if (p.threadId && p.threadId !== owner || p.inputId && !inputIds.has(p.inputId) || p.runId && !runIds.has(p.runId) ||
          "attemptId" in p && p.attemptId && !attemptIds.has(p.attemptId)) return false;
      if (p.commandId && !commandIds.has(p.commandId) && !(p.source === "runtime" && p.stage === "rejected" && p.threadId === owner)) return false;
      if (p.commandId && p.inputId && commandInputs.get(p.commandId) !== p.inputId) return false;
      if ("attemptId" in p && p.attemptId && p.runId && attemptRuns.get(p.attemptId) !== p.runId) return false;
      return (by === "thread" && p.threadId === owner) || !!(p.commandId && commandIds.has(p.commandId) ||
        p.inputId || p.runId || "attemptId" in p && p.attemptId);
    });
    // Retention may remove a refusal and leave only its trailing admission end.
    // A later receipt for the same command does not identify that request.
    const admissionKey = ({ point: p }: typeof candidates[number]) =>
      p.source === "runtime" ? JSON.stringify([p.generation, p.requestId, p.operation, p.commandId, p.threadId]) : undefined;
    const anchorsByRequest = new Set(candidates.filter(({ point: p }) => p.source === "runtime" &&
      (p.stage === "accepted" || p.stage === "replay" || p.stage === "rejected" ||
        p.stage === "admission" && p.edge === "start")).map(admissionKey));
    const matched = candidates.filter(row => {
      const p = row.point;
      if (p.source !== "runtime" || p.stage !== "admission" || p.edge !== "end" ||
          anchorsByRequest.has(admissionKey(row))) return true;
      gaps.add("transport_unresolved");
      return false;
    });
    const transportExpiry = transportMeasurements(directory, now, matched, gaps);
    for (const r of matched) anchors.set("point:" + r.id, r.point.generation + ":" + r.point.eventId);
    const projection = projectMeasurements(matched.map(r => r.point));
    const { events } = projection;
    entries.push(...events);
    if ((!events.length && !refusals.length) || selected.some(i => Date.parse(String(i.created_at)) <= now - 86_400_000)) gaps.add("expired_or_missing");
    if (by === "command" && !input && !refusals.length && !matched.some(({ point: p }) => p.source === "runtime" &&
      p.stage === "rejected" && p.commandId === id && p.threadId === owner)) denied();
    const identity = JSON.stringify([access.kind === "local" ? scope : access.reader.key, by, id, owner, members.map(link => [link.id, otherThread(link)])]);
    return paginate(identity, entries, anchors, seq, sync, gaps, Math.min(expires, transportExpiry), projection, attempts);

    function paginate(identity: string, entries: Entry[], anchors: Map<string, string>, seq: number,
      sync: Row[], gaps: Set<string>, expires: number,
      { timings, firstTokens, clickToVisible }: ReturnType<typeof projectMeasurements>, attempts: Row[]) {
      const old = cursor ? cache.get(cursor) : undefined;
      // Immutable events use their anchors. Only mutable business rows need a revision.
      const current = new Map<string, string>();
      for (const e of entries) {
        if ("point" in e) current.set(e.key, e.evidence + ":" + ("gap" in e ? e.gap : ""));
        else if (e.key.startsWith("sync:")) current.set(e.key, "");
        else if (e.key.startsWith("history:")) current.set(e.key,
          JSON.stringify([e.fact.parent_run_id, e.fact.claimed_at, e.fact.ended_at, e.fact.reason]));
        else current.set(e.key, JSON.stringify(Object.values(e.fact)));
      }
      const valid = old && old.target === identity && old.seq <= seq &&
        [...old.entries.keys()].every(key => current.has(key)) &&
        [...old.anchors].every(([key, value]) => anchors.get(key) === value) &&
        (seq === old.seq || sync.filter(r => Number(r.seq) > old.seq).length === seq - old.seq);
      if (cursor && !valid) gaps.add("cursor_reset");
      // Keep identities, never replay cached data after a permission or retention change.
      const pending = new Set(valid ? old.pending : []);
      const index = new Map(entries.map(entry => [entry.key, entry]));
      for (const [key, value] of current) {
        if (!valid || old.entries.get(key) !== value) pending.add(key);
      }
      const page = [...pending];
      const next = randomUUID();

      const expiry = setTimeout(() => cache.delete(next), Math.min(300_000, Math.max(0, expires - Date.now()))).unref();
      cache.set(next, { expiry, target: identity, entries: current, pending: page.slice(limit), anchors, seq });
      if (cache.size > 4) {
        const oldest = cache.keys().next().value!;
        clearTimeout(cache.get(oldest)!.expiry);
        cache.delete(oldest);
      }
      return runDetailsPageSchema.parse({ mode: valid ? "upsert" : "replace", cursor: next, throughSeq: seq, hasMore: page.length > limit,
        entries: page.slice(0, limit).map(key => index.get(key)!), gaps: [...gaps], timings, clickToVisible,
        firstToken: attempts.map(a => ({ attemptId: a.id, evidence: firstTokens.has(String(a.id)) ? "measured" : "unknown" })) });
    }
  };
}
