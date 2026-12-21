import { LOCAL_COMMAND_SCOPE, type ThreadId } from "@workloom/contracts";
import { randomUUID } from "node:crypto";
import type { DatabaseSync, SQLOutputValue } from "node:sqlite";
import { projectMeasurements } from "../../shared/run-projection.ts";
import { readMeasurements } from "../measurement-reader.ts";

type Target = { by: "command" | "thread" | "input" | "run"; id: string };
type Authorize = (scope: string, threadId: ThreadId) => void | Promise<void>;
type Row = Record<string, SQLOutputValue>;
type Entry = { key: string; fact: Row } | ReturnType<typeof projectMeasurements>["events"][number];
const scope = LOCAL_COMMAND_SCOPE;

function denied(): never { throw new Error("Run details unavailable"); }

export function createRunQuery(db: DatabaseSync, authorize: Authorize, directory?: string) {
  const all = (sql: string, ...args: string[]) => db.prepare(sql).all(...args);
  const cache = new Map<string, { target: string; entries: Map<string, string>; pending: string[]; anchors: Map<string, string>; seq: number }>();
  return async function queryRunDetails(target: Target, cursor?: string, limit = 100) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw new RangeError("Invalid page size");
    const { by, id } = target;
    const now = Date.now();
    const { rows, gaps } = readMeasurements(directory, now);
    const receipt = by === "command" ? all("SELECT thread_id,input_id FROM command_receipts WHERE scope=? AND command_id=?", scope, id)[0] : undefined;
    const rejected = rows.filter(({ point: p }) => p.source === "runtime" && p.stage === "rejected" && p.commandId === id);
    const owners = new Set(rejected.map(({ point: p }) => p.source === "runtime" ? p.threadId : undefined));
    const owner = by === "thread" ? id : by === "command" ? receipt?.thread_id ?? (owners.size === 1 ? [...owners][0] : undefined)
      : by === "input" ? all("SELECT thread_id FROM thread_inputs WHERE id=?", id)[0]?.thread_id
      : by === "run" ? all("SELECT thread_id FROM runs WHERE id=?", id)[0]?.thread_id : undefined;
    if (typeof owner !== "string" || !all("SELECT id FROM threads WHERE id=?", owner).length) denied();
    await authorize(scope, owner as ThreadId);
    const input = by === "input" ? id : receipt?.input_id;
    const inputs = all("SELECT id,status,source_kind,created_at,updated_at,target_run_id FROM thread_inputs WHERE thread_id=?", owner);
    const runs = all("SELECT id,input_id,status,created_at,started_at,finished_at,awaiting_request FROM runs WHERE thread_id=?", owner)
      .filter(r => by === "thread" || (by === "run" ? r.id === id : r.input_id === input ||
        inputs.some(i => i.id === input && i.target_run_id === r.id)));
    const runIds = new Set(runs.map(r => r.id));
    const selected = inputs.filter(i => by === "thread" || i.id === input || runIds.has(i.target_run_id) || runs.some(r => r.input_id === i.id));
    const inputIds = new Set(selected.map(i => i.id));
    const commands = all("SELECT command_id,input_id,run_id,created_at FROM command_receipts WHERE thread_id=? AND scope=?", owner, scope)
      .filter(c => inputIds.has(c.input_id));
    const commandIds = new Set(commands.map(c => c.command_id));
    if (by === "command") commandIds.add(id);
    const attempts = all(`SELECT a.id,a.run_id,a.dispatched_at,a.dispatch_kind,a.dispatch_decided_at,a.lost_at
      FROM attempts a JOIN runs r ON r.id=a.run_id WHERE r.thread_id=?`, owner).filter(a => runIds.has(a.run_id));
    const attemptIds = new Set(attempts.map(a => a.id));
    const entries: Entry[] = [];
    const add = (kind: string, facts: Row[], key = "id") => {
      for (const fact of facts) entries.push({ key: kind + ":" + String(fact[key]), fact });
    };
    add("command", commands, "command_id");
    add("input", selected);
    add("run", runs);
    add("attempt", attempts);
    const anchors = new Map<string, string>();
    const links = all(`SELECT id,parent_thread_id,child_thread_id,parent_run_id,bound_run_id,status,history_version
      FROM delegations WHERE parent_thread_id=? OR child_thread_id=? ORDER BY id`, owner, owner);
    const related = new Set<string>();
    for (const link of links) {
      const history = all(`SELECT seq,version,delegation_id,bound_run_id,bound_attempt_id,kind,at,parent_run_id,
        parent_attempt_id,input_id,claimed_at,ended_at,reason FROM delegation_history WHERE delegation_id=? ORDER BY seq`, String(link.id));
      if (by !== "thread" && !runIds.has(link.parent_run_id) && !runIds.has(link.bound_run_id) &&
          !history.some(h => runIds.has(h.parent_run_id) || inputIds.has(h.input_id) || runIds.has(h.bound_run_id))) continue;
      related.add(String(link.parent_thread_id === owner ? link.child_thread_id : link.parent_thread_id));
      add("delegation", [link]);
      if (link.history_version !== 1) gaps.add("unknown_before_upgrade");
      for (const h of history) {
        if (h.version !== 1) { gaps.add("unsupported_history"); continue; }
        add("history", [h], "seq");
        anchors.set("history:" + String(h.seq), JSON.stringify([link.id, h.at, h.kind]));
      }
    }
    const seq = Number(all("SELECT high_water FROM thread_clocks WHERE thread_id=?", owner)[0]?.high_water ?? 0);
    const sync = all("SELECT seq,event_type,run_id,attempt_id,created_at FROM thread_events WHERE thread_id=? ORDER BY seq", owner);
    if (sync.length !== seq || sync.some((r, i) => r.seq !== i + 1)) gaps.add("sync_gap");
    for (const event of sync) anchors.set("sync:" + String(event.seq), String(event.created_at));
    add("sync", sync.filter(r => by === "thread" || runIds.has(r.run_id)), "seq");
    const direct = new Set(rows.filter(({ point: p }) => {
      if (p.source !== "runtime" && p.source !== "provider" && p.source !== "desktop") return false;
      if (p.threadId && p.threadId !== owner || p.inputId && !inputIds.has(p.inputId) || p.runId && !runIds.has(p.runId) ||
          "attemptId" in p && p.attemptId && !attemptIds.has(p.attemptId)) return false;
      return (by === "thread" && p.threadId === owner) || !!(p.commandId && commandIds.has(p.commandId) ||
        p.inputId || p.runId || "attemptId" in p && p.attemptId);
    }));
    const requests = new Set([...direct].map(r => r.point.requestId));
    const matched = rows.filter(r => requests.has(r.point.requestId) &&
      (r.point.source === "host" || r.point.source === "persistence" || direct.has(r)));
    for (const r of matched) anchors.set("point:" + r.id, r.point.generation + ":" + r.point.eventId);
    const { events, timings, firstTokens } = projectMeasurements(matched.map(r => r.point));
    entries.push(...events);
    if (!events.length || selected.some(i => Date.parse(String(i.created_at)) <= now - 86_400_000)) gaps.add("expired_or_missing");
    for (const thread of related) await authorize(scope, thread as ThreadId);
    const identity = JSON.stringify([by, id, owner, ...related]);
    const old = cursor ? cache.get(cursor) : undefined;
    const current = new Map(entries.map(e => [e.key, JSON.stringify(e)]));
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
    cache.set(next, { target: identity, entries: current, pending: page.slice(limit), anchors, seq });
    if (cache.size > 32) cache.delete(cache.keys().next().value!);
    return { mode: valid ? "upsert" : "replace", cursor: next, throughSeq: seq, hasMore: page.length > limit,
      entries: page.slice(0, limit).map(key => index.get(key)!), gaps: [...gaps], timings,
      firstToken: attempts.map(a => ({ attemptId: a.id, evidence: firstTokens.has(String(a.id)) ? "measured" : "unknown" })) };
  };
}
