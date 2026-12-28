import { mkdtempSync, rmSync } from "node:fs";
import { cpus, tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { Writable } from "node:stream";
import { Effect } from "effect";
import { HostStateDb, makeHostStateDbLayer } from "../src/persistence/host-state-db.ts";
import { onWriteCommit, withWriteTx, type SqliteDb } from "../src/persistence/sqlite.ts";
import { createThreadEventSource } from "../src/persistence/runtime/thread-event-source.ts";
import { createThreadReadStore } from "../src/persistence/runtime/thread-read-store.ts";
import { appendThreadEvent } from "../src/persistence/runtime/thread-events.ts";
import { ThreadEventBus } from "../src/runtime/thread-event-bus.ts";

const at = "2026-12-01T00:00:00.000Z";
const encode = (event: { type: string }) => Buffer.from(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
function measure(db: SqliteDb, count: number) {
  const sql = db.$client;
  const project = randomUUID(), slot = randomUUID();
  const cwd = "/bench/" + project;
  const context = JSON.stringify({ projectId: project, worktreeId: slot, checkout: { root: cwd, branch: "main", head: "a".repeat(40) },
    selection: { instanceId: "codex", model: "bench" }, policy: { cwd, runtimeMode: "approval-required", interactionMode: "default" } }).padEnd(536);
  const pending = new Set<string>();
  const thread = sql.prepare("INSERT INTO threads(id,project_id,worktree_id,title,created_at,updated_at) VALUES(?,?,?,?,?,?)");
  const binding = sql.prepare("INSERT INTO thread_provider_bindings VALUES(?,?,?,?)");
  const input = sql.prepare("INSERT INTO thread_inputs(id,thread_id,source_kind,delivery_mode,status,created_at,updated_at,position,prompt,attachments_json) VALUES(?,?,'user','auto','dispatched',?,?,?,'bench','[]')");
  const run = sql.prepare("INSERT INTO runs(input_id,id,thread_id,status,first_context_json,created_at,started_at,finished_at,error_code,error_message) VALUES(?,?,?,?,?,?,?,?,?,?)");
  withWriteTx(db, () => {
    sql.prepare("INSERT INTO projects(id,name,workspace_root,status) VALUES(?,'Bench',?,'active')").run(project,cwd);
    sql.prepare("INSERT INTO worktree_slots(id,project_id,checkout_path,readonly) VALUES(?,?,?,0)").run(slot,project,cwd);
    for (let i=0;i<count;i++) {
      const id = randomUUID();
      thread.run(id, project, slot, "Thread " + i, at, at);
      binding.run(id, "codex", randomUUID(), at);
      for (let j=0;j<3;j++) {
        const inputId = randomUUID(), k = i*3+j;
        const status = k%20 === 0 ? "running" : k%10 === 1 ? "failed" : "succeeded";
        if (status === "running") pending.add(id);
        input.run(inputId,id,at,at,j);
        run.run(inputId,randomUUID(),id,status,context,at,at,status==="running"?null:at,status==="failed"?"IO":null,status==="failed"?"read failed":null);
      }
    }
  });
  const reads = createThreadReadStore(db);
  const target = reads.list({limit:1})[0]!;
  const record = reads.snapshot(target.id)!.runs[0]!;
  for (const n of [1,4]) {
    let start = 0, fanout = 0, commit = 0, delivered = 0;
    const before = onWriteCommit(sql, () => { start = performance.now(); });
    const bus = new ThreadEventBus(createThreadEventSource(db));
    const after = onWriteCommit(sql, () => { fanout = performance.now()-start; });
    bus.listeners.set(target.id,new Set());
    for (let i=0;i<n;i++) {
      const sink = new Writable({write(_chunk,_enc,done){ delivered++; done(); }});
      bus.listeners.get(target.id)!.add(event => { sink.write(encode(event)); });
      bus.index.add(thread => { const event = {type:"thread.upserted",thread:{...thread,pendingRequestCount:Number(pending.has(thread.id))}}; sink.write(encode(event)); });
    }
    const exec = sql.exec;
    const samples: number[][] = [];
    for (let i=0;i<35;i++) {
      const begin = performance.now();
      const event = {type:"threads.snapshot", threads:reads.list({limit:count}).map(thread => ({...thread,pendingRequestCount:Number(pending.has(thread.id))}))};
      const bytes = encode(event).length, query = performance.now()-begin;
      sql.exec = function(statement) {
        if (statement !== "COMMIT") return exec.call(this,statement);
        const t = performance.now(); exec.call(this,statement); commit = performance.now()-t;
      };
      delivered = 0;
      const t = performance.now();
      try {
        withWriteTx(db, tx => {
          appendThreadEvent(tx,target.id,{kind:"threadUpdated",thread:target},at);
          appendThreadEvent(tx,target.id,{kind:"runUpdated",run:record},at);
        });
      } finally { sql.exec = exec; }
      const total = performance.now()-t;
      if (delivered !== 3*n) throw new Error("Missing SSE frames");
      if (i>=5) samples.push([bytes,query,commit,fanout,total,total/commit,100*fanout/total]);
    }
    const raw = samples[0]!.map((_,j) => {
      const sorted = samples.map(row=>row[j]!).sort((a,b)=>a-b);
      return [sorted[14]!,sorted[28]!,sorted[29]!];
    });
    const stats = raw.map(column => column.map(value => Number(value.toFixed(4))));
    const limits = count === 200
      ? { bytes: 256 * 1024, queryMs: 25, totalMs: 10, fanoutMs: 5 }
      : { bytes: 512 * 1024, queryMs: 50, totalMs: 15, fanoutMs: 10 };
    const aboveAbsoluteBudget = raw[0]![2]! > limits.bytes || raw[1]![1]! > limits.queryMs
      || raw[4]![1]! > limits.totalMs || raw[3]![1]! > limits.fanoutMs;
    const diagnostics = {
      totalOverCommit: { p50: raw[5]![0]!, reference: 3, flagged: raw[5]![0]! >= 3 },
      fanoutPercent: { p50: raw[6]![0]!, reference: 50, flagged: raw[6]![0]! >= 50 },
    };
    // Legacy aggregate is informational only; either diagnostic can fire independently.
    const aboveRelativeBudget = diagnostics.totalOverCommit.flagged || diagnostics.fanoutPercent.flagged;
    console.log(JSON.stringify({ threads: count, subscribers: n+"+"+n, stats, aboveRelativeBudget,
      diagnostics, limits, aboveAbsoluteBudget }));
    if (aboveAbsoluteBudget) process.exitCode = 1;
    before(); bus.close(); after();
    if (count === 500 && n === 4) {
      const slow = new Writable({write() { /* stalled reader */ }});
      const frame = {type:"threads.snapshot",threads:reads.list({limit:count}).map(thread => ({...thread,pendingRequestCount:Number(pending.has(thread.id))}))};
      slow.write(encode(frame));
      const firstFrameBytes = slow.writableLength;
      const upsert = {type:"thread.upserted", thread:frame.threads[0]};
      const update = encode(upsert);
      let upserts = 0;
      while (slow.writableLength <= 1024*1024) { slow.write(update); upserts++; }
      console.log("stalled Writable", {firstFrameBytes,upserts,bytesBeforeDisconnect:slow.writableLength});
      slow.destroy();
    }
  }
}
console.log(process.version,cpus()[0]?.model,"WAL/NORMAL; 536 B context; immediate Writable, no network latency; 5 warmups + 30 samples; p50/p95/max: bytes, query ms, COMMIT ms, fanout ms, total ms, total/COMMIT, fanout/total %");
const root = mkdtempSync(join(tmpdir(),"workloom-fanout-"));
try {
  for (const count of [200,500]) await Effect.runPromise(Effect.map(HostStateDb, db => measure(db,count)).pipe(Effect.provide(makeHostStateDbLayer(join(root,count+".db")))));
} finally { rmSync(root,{recursive:true,force:true}); }
