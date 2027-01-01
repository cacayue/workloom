import { cpSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { FirstExecutionContext } from "@workloom/contracts";
import * as Effect from "effect/Effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HOST_STATE_BASELINE_USER_VERSION } from "../../host-state-db.ts";
import { openSqliteDatabaseScoped, type SqliteDb } from "../../sqlite.ts";
import { createDelegationStore, DelegationAdmissionError } from "../delegation-store.ts";
import { collaborationFacts } from "../run-collaboration.ts";
import { createRuntimeExecutionStore } from "../execution-store.ts";
import { createSendCommandStore } from "../runtime-store.ts";
import { createBoardStore } from "../board-store.ts";
import { eq } from "drizzle-orm";
import { boardRevisions, delegations, runs, threadEvents, threadInputs, threads } from "../schema.ts";
import { createWorkspaceStore } from "../workspace-store.ts";
import { createThreadReadStore } from "../thread-read-store.ts";
import { handleSessionEvent } from "../../../runtime/attempt-events.ts";
import type { ExecutorState } from "../../../runtime/attempt-state.ts";

const migrationsFolder = fileURLToPath(new URL("../../../../drizzle/", import.meta.url));
const tempDirs: string[] = [];

function createTempDir(prefix: string) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  vi.restoreAllMocks();
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

function makeFirstContext(runtimeMode: FirstExecutionContext["policy"]["runtimeMode"] = "read-only"): FirstExecutionContext {
  return {
    projectId: null,
    worktreeId: null,
    checkout: null,
    selection: { instanceId: "codex-default", model: "gpt-5.3-codex" },
    policy: { cwd: "/tmp/workloom-test", runtimeMode, interactionMode: "default", maxRuntimeMode: runtimeMode },
  };
}

function seedLegacyParentThreadAndRun(db: SqliteDb, at: string) {
  const parentThreadId = "thread-parent";
  const parentRunId = "run-parent";
  const firstContext = makeFirstContext("full-access");
  db.$client.prepare(`INSERT INTO threads (id, title, collaboration_enabled, read_only, queue_state, created_at, updated_at)
    VALUES (?, '主线程任务', 0, 0, 'active', ?, ?)`).run(parentThreadId, at, at);
  db.$client.prepare(`INSERT INTO thread_inputs (id, thread_id, source_kind, delivery_mode, status, created_at, updated_at, position, prompt, attachments_json)
    VALUES ('inp-parent', ?, 'user', 'auto', 'queued', ?, ?, 0, '主线程任务', '[]')`).run(parentThreadId, at, at);
  db.$client.prepare(`INSERT INTO runs (id, input_id, thread_id, status, first_context_json, created_at)
    VALUES (?, 'inp-parent', ?, 'queued', ?, ?)`).run(parentRunId, parentThreadId, JSON.stringify(firstContext), at);
  return { parentThreadId, parentRunId };
}

function seedParentThreadAndRun(db: SqliteDb, at: string) {
  const commands = createSendCommandStore(db);
  const launched = commands.acceptLaunch({
    command: {
      scope: "local",
      commandId: "cmd-parent-launch",
      threadId: "thread-parent",
      binding: { projectId: null, worktreeId: null },
      prompt: "主线程任务",
    },
    payloadFingerprint: "fp-parent",
    firstContext: makeFirstContext("full-access"),
    checkedBinding: { binding: { projectId: null, worktreeId: null }, project: null, slot: null },
    at,
  });
  if (launched.kind !== "accepted" || !launched.receipt.runId) throw new Error("Failed to seed parent thread");
  return { parentThreadId: "thread-parent", parentRunId: launched.receipt.runId };
}

describe("delegation-store and result notification schema", () => {
  it("upgrades a queued v9 pointer to a single-member batch without changing its identity", async () => {
    const root = createTempDir("delegation-v9-");
    const dbPath = join(root, "host.sqlite");
    const old = join(root, "old");
    for (const dir of readdirSync(migrationsFolder).filter(name => name <= "20261214081206_collaboration_targets"))
      cpSync(join(migrationsFolder, dir), join(old, dir), { recursive: true });
    const at = "2026-12-14T01:00:00.000Z";
    const key = { delegationId: "d1", boundRunId: "child-run", boundAttemptId: "attempt" };
    await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
      const db = yield* openSqliteDatabaseScoped({ dbPath, migrationsFolder: old });
      const { parentThreadId } = seedLegacyParentThreadAndRun(db, at);
      db.$client.prepare(`INSERT INTO thread_inputs(id,thread_id,source_kind,delivery_mode,status,created_at,updated_at,
        position,prompt,attachments_json,delegation_id,delegation_meta_json)
        VALUES ('notice',?,'delegation_result','queue','queued',?,?,1,'result','[]','d1',?)`)
        .run(parentThreadId, at, at, JSON.stringify(key));
    })));
    await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
      const db = yield* openSqliteDatabaseScoped({ dbPath, migrationsFolder, permissionMigrationDrivers: new Map([["codex-default", "codex"]]) });
      const input = db.select().from(threadInputs).where(eq(threadInputs.id, "notice")).get();
      expect(input).toMatchObject({ status: "queued", delegationMetaJson: [key] });
      expect(db.$client.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    })));
  });

  it("invalidates cached v13 Board projections once without rewriting the ledger on upgrade or restart", async () => {
    const root = createTempDir("board-v13-");
    const dbPath = join(root, "host.sqlite");
    const old = join(root, "old");
    for (const dir of readdirSync(migrationsFolder).filter(name => name <= "20261216043355_working_board"))
      cpSync(join(migrationsFolder, dir), join(old, dir), { recursive: true });
    const at = "2026-12-16T01:00:00.000Z";
    const row = await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
      const db = yield* openSqliteDatabaseScoped({ dbPath, migrationsFolder: old });
      const { parentThreadId: rootId, parentRunId: authorRunId } = seedLegacyParentThreadAndRun(db, at);
      const request = { requestKey: "save", kind: "note", title: "Review", markdown: "Pending" } as const;
      const block = { blockId: "first", revision: 1, kind: request.kind, title: request.title, markdown: request.markdown,
        visibility: "parent", ownerThreadId: rootId, authorThreadId: rootId, authorRunId, updatedAt: at,
        sources: [], superseded: false } as const;
      // Seed the historical layout, before v17 removed checked_through.
      db.$client.prepare(`INSERT INTO board_revisions
        (root_id, cursor, block_id, revision, author_thread_id, request_key, request, block, checked_through)
        VALUES (?, 1, ?, ?, ?, ?, ?, ?, '[]')`).run(rootId, block.blockId, block.revision, rootId,
          request.requestKey, JSON.stringify(request), JSON.stringify(block));
      return { rootId, cursor: 1, blockId: block.blockId, revision: block.revision,
        authorThreadId: rootId, requestKey: request.requestKey, request, block };
    })));
    for (let boot = 0; boot < 2; boot++) {
      await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
        const db = yield* openSqliteDatabaseScoped({ dbPath, migrationsFolder, permissionMigrationDrivers: new Map([["codex-default", "codex"]]) });
        expect(createBoardStore(db).view(row.rootId)).toMatchObject({ cursor: 2, blocks: [row.block] });
        expect(db.select().from(boardRevisions).all()).toEqual([row]);
      })));
    }
  });

  it("applies v17 migration cleanly with triggers, delegation_result constraints without responsibility tables", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const db = yield* openSqliteDatabaseScoped({ dbPath: ":memory:", migrationsFolder });
          const version = db.$client.prepare("PRAGMA user_version").get()?.user_version;
          expect(version).toBe(HOST_STATE_BASELINE_USER_VERSION);
          expect(version).toBe(17);
          expect(db.$client.prepare(`SELECT name FROM sqlite_schema WHERE tbl_name IN
            ('deliverable_responsibilities', 'responsibility_handoffs', 'deliverable_associations')`).all()).toEqual([]);
          expect(db.$client.prepare("SELECT count(*) AS n FROM board_revisions").get()?.n).toBe(0);
          expect(db.$client.prepare("PRAGMA index_list(board_revisions)").all()).toEqual(expect.arrayContaining([
            expect.objectContaining({ name: "board_request", unique: 1 }),
            expect.objectContaining({ name: "board_revision", unique: 1 }),
          ]));

          const triggers = db.$client
            .prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' ORDER BY name")
            .all()
            .map(r => String(r.name));
          expect(triggers).toContain("ledger_input_insert");
          expect(triggers).toContain("ledger_input_update");

          const at = "2026-12-13T08:00:00.000Z";
          const { parentThreadId, parentRunId } = seedParentThreadAndRun(db, at);

          expect(createDelegationStore(db).rootCollaborationEnabled(parentThreadId)).toBe(true);

          // delegation_result must use delivery_mode = 'queue' (steer is forbidden by CHECK constraint).
          expect(() =>
            db.insert(threadInputs).values({
              id: "input-bad-steer",
              threadId: parentThreadId,
              sourceKind: "delegation_result",
              continuationJson: null,
              delegationId: "del-1",
              delegationMetaJson: [{ delegationId: "del-1", boundRunId: parentRunId, boundAttemptId: null }],
              deliveryMode: "steer",
              status: "queued",
              position: 1,
              prompt: "result pointer",
              attachmentsJson: [],
              createdAt: at,
              updatedAt: at,
            }).run(),
          ).toThrow(/Failed query: insert into "thread_inputs"/);

          // Batches retain the first identity and no longer rely on a unique input per delegation.
          db.insert(threadInputs).values({
            id: "input-ok-1",
            threadId: parentThreadId,
            sourceKind: "delegation_result",
            continuationJson: null,
            delegationId: "del-1",
            delegationMetaJson: [{ delegationId: "del-1", boundRunId: parentRunId, boundAttemptId: null }],
            deliveryMode: "queue",
            status: "queued",
            position: 1,
            prompt: "result pointer",
            attachmentsJson: [],
            createdAt: at,
            updatedAt: at,
          }).run();

          expect(db.$client.prepare("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='thread_inputs'").all()
            .map(index => index.name)).toContain("queued_delegation_results");
        }),
      ),
    );
  });

  function seedAdmission(db: SqliteDb) {
    const at = "2026-12-13T08:01:00.000Z";
    const { parentThreadId, parentRunId } = seedParentThreadAndRun(db, at);
    const store = createDelegationStore(db);

    const baseInput = {
      parentThreadId,
      parentRunId,
      requestKey: "req-1",
      payloadHash: "hash-a",
      prompt: "只读复核当前 diff",
      requestedTarget: { instanceId: "codex-default", model: "gpt-5.3-codex" },
      firstContext: makeFirstContext("read-only"),
      at,
    };

    const first = store.admit(baseInput);
    expect(first.kind).toBe("admitted");
    expect(first.delegation.shortHandle).toBe("d1");
    expect(first.delegation.depth).toBe(1);
    expect(first.delegation.status).toBe("queued");
    return { store, baseInput, first, parentThreadId, at };
  }

  it("replays identical requests and rejects conflicting hashes", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const db = yield* openSqliteDatabaseScoped({ dbPath: ":memory:", migrationsFolder });
          const { store, baseInput, first } = seedAdmission(db);
          // Same requestKey + same payloadHash returns the exact same short handle.
          const replayed = store.admit(baseInput);
          expect(replayed.kind).toBe("replayed");
          expect(replayed.delegation.id).toBe(first.delegation.id);
          expect(replayed.delegation.shortHandle).toBe("d1");

          expect(() => store.admit({ ...baseInput, payloadHash: "hash-b" })).toThrowError(
            expect.objectContaining({ code: "request_key_conflict", constructor: DelegationAdmissionError }),
          );
        }),
      ),
    );
  });

  it("blocks grandchildren", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const db = yield* openSqliteDatabaseScoped({ dbPath: ":memory:", migrationsFolder });
          const { store, baseInput, first } = seedAdmission(db);
          // max_depth = 1: child thread cannot spawn another delegation.
          expect(() => store.admit({
            ...baseInput,
            parentThreadId: first.delegation.childThreadId,
            parentRunId: first.delegation.boundRunId!,
            requestKey: "req-grandchild",
          })).toThrowError(expect.objectContaining({
            constructor: DelegationAdmissionError, code: "slot_or_depth_limit",
          }));
        }),
      ),
    );
  });

  it("blocks direct sends and read-only resume", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const db = yield* openSqliteDatabaseScoped({ dbPath: ":memory:", migrationsFolder });
          const { first, parentThreadId, at } = seedAdmission(db);
          // Only an admitted managed child can pass the send gateway; raw sends cannot bypass the ledger.
          const workspaceStore = createWorkspaceStore(db);
          expect(workspaceStore.readBinding(first.delegation.childThreadId, "send").binding.projectId).toBeNull();
          db.insert(threads).values({ id: "observer", parentThreadId, readOnly: true,
            title: "Native observation", createdAt: at, updatedAt: at }).run();
          expect(() => workspaceStore.readBinding("observer", "send")).toThrow("Thread:ReadOnly");
          expect(first.delegation.runtimeMode).toBe("read-only");

          const sendStore = createSendCommandStore(db);
          expect(() =>
            sendStore.accept({
              command: {
                scope: "local",
                commandId: "cmd-direct-child-send",
                threadId: first.delegation.childThreadId,
                prompt: "偷偷续写",
                deliveryMode: "queue",
              },
              payloadFingerprint: "fp-child-send",
              firstContext: makeFirstContext("read-only"),
              at,
            }),
          ).toThrow("Thread:ReadOnly");

          const execStore = createRuntimeExecutionStore(db);
          expect(() => execStore.resumeThread(first.delegation.childThreadId, "cmd-resume-child", "continue", at, false)).toThrow("Thread:ReadOnly");

          const childRow = db.select().from(threads).where(() => undefined).all().find(t => t.id === first.delegation.childThreadId);
          expect(childRow?.readOnly).toBe(true);
          expect(childRow?.parentThreadId).toBe(parentThreadId);
        }),
      ),
    );
  });

  it("prevents concurrent slot oversubscription across two SQLite connections racing BEGIN IMMEDIATE", async () => {
    const dir = createTempDir("workloom-delegation-race-");
    const dbPath = join(dir, "host-state.db");
    const at = "2026-12-13T08:02:00.000Z";

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const firstDb = yield* openSqliteDatabaseScoped({ dbPath, migrationsFolder });
          const secondDb = yield* openSqliteDatabaseScoped({ dbPath, migrationsFolder, busyTimeoutMs: 0 });
          const { parentThreadId, parentRunId } = seedParentThreadAndRun(firstDb, at);

          const firstStore = createDelegationStore(firstDb);
          const secondStore = createDelegationStore(secondDb);

          // Inject second connection winning the slot right before first connection enters BEGIN IMMEDIATE.
          const origExec = firstDb.$client.exec.bind(firstDb.$client);
          let secondAdmitted = false;
          vi.spyOn(firstDb.$client, "exec").mockImplementation((sql: string) => {
            if (!secondAdmitted && sql === "BEGIN IMMEDIATE") {
              secondAdmitted = true;
              const win = secondStore.admit({
                parentThreadId,
                parentRunId,
                requestKey: "race-req-2",
                payloadHash: "hash-2",
                prompt: "竞争者 2",
                requestedTarget: { instanceId: "codex-default", model: "gpt-5.3-codex" },
                firstContext: makeFirstContext("read-only"),
                maxActiveSlots: 1,
                at,
              });
              expect(win.kind).toBe("admitted");
            }
            return origExec(sql);
          });

          try {
            firstStore.admit({
              parentThreadId,
              parentRunId,
              requestKey: "race-req-1",
              payloadHash: "hash-1",
              prompt: "竞争者 1",
              requestedTarget: { instanceId: "codex-default", model: "gpt-5.3-codex" },
              firstContext: makeFirstContext("read-only"),
              maxActiveSlots: 1,
              at,
            });
            expect.fail("expected slot_or_depth_limit");
          } catch (error) {
            expect(error).toBeInstanceOf(DelegationAdmissionError);
            expect((error as DelegationAdmissionError).code).toBe("slot_or_depth_limit");
          }

          expect(secondAdmitted).toBe(true);
          expect(firstStore.countActiveByParent(parentThreadId)).toBe(1);
          expect(firstStore.hasActiveDelegations(parentThreadId)).toBe(true);
        }),
      ),
    );
  });

  it("settles delivered steer follow-ups on restart when owner enters restart continuation and unpauses empty child queue on cancel", async () => {
    const dir = createTempDir("workloom-delegation-steer-recover-");
    const dbPath = join(dir, "host-state.db");
    const at = "2026-12-14T08:00:00.000Z";
    const restartAt = "2026-12-14T08:01:00.000Z";

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const db = yield* openSqliteDatabaseScoped({ dbPath, migrationsFolder });
          const { parentThreadId, parentRunId } = seedParentThreadAndRun(db, at);
          const store = createDelegationStore(db);

          const first = store.admit({
            parentThreadId,
            parentRunId,
            requestKey: "steer-owner",
            payloadHash: "hash-owner",
            prompt: "初轮审查",
            requestedTarget: { instanceId: "codex-default", model: "gpt-5.3-codex" },
            firstContext: makeFirstContext("read-only"),
            at,
          });
          const ownerRunId = first.delegation.boundRunId!;
          const childThreadId = first.delegation.childThreadId;
          db.update(threadInputs).set({ status: "dispatched", updatedAt: at })
            .where(eq(threadInputs.threadId, childThreadId)).run();

          // Simulate a delivered steer follow-up whose original target Run is cancelled on host restart
          // while the owner delegation enters awaiting_restart_continuation with a queued restart_auto input.
          db.insert(threadInputs).values({
            id: "inp-steer-1",
            threadId: childThreadId,
            sourceKind: "user",
            continuationJson: null,
            prompt: "插话补充",
            attachmentsJson: [],
            deliveryMode: "steer",
            targetRunId: ownerRunId,
            status: "dispatched",
            position: 2,
            createdAt: at,
            updatedAt: at,
          }).run();
          db.insert(delegations).values({
            id: "del-steer-1",
            parentThreadId,
            parentRunId,
            childThreadId,
            depth: 1,
            requestKey: "follow-up:inp-steer-1",
            payloadHash: "hash-steer",
            followUpInputId: "inp-steer-1",
            boundRunId: null,
            shortHandle: "d2",
            status: "running",
            requestedTargetJson: JSON.stringify({ instanceId: "codex-default", model: "gpt-5.3-codex" }),
            createdAt: at,
            updatedAt: at,
          }).run();
          db.update(runs).set({ status: "cancelled", finishedAt: restartAt }).where(eq(runs.id, ownerRunId)).run();
          db.update(delegations).set({ status: "awaiting_restart_continuation", updatedAt: restartAt })
            .where(eq(delegations.id, first.delegation.id)).run();
          db.insert(threadInputs).values({
            id: "inp-restart-auto",
            threadId: childThreadId,
            sourceKind: "continuation",
            continuationJson: { kind: "restart_auto", sourceRunId: ownerRunId },
            prompt: "restart",
            attachmentsJson: [],
            deliveryMode: "queue",
            status: "queued",
            position: 3,
            createdAt: restartAt,
            updatedAt: restartAt,
          }).run();

          store.recoverDelegations(restartAt);

          expect(store.getById(first.delegation.id)?.status).toBe("awaiting_restart_continuation");
          const steer = store.getById("del-steer-1");
          expect(steer?.status).toBe("interrupted");
          expect(steer?.errorCode).toBe("hostRestart");
          expect(steer?.boundRunId).toBeTruthy();
          expect(steer?.notifiedInputId).toBeTruthy();
          expect(store.countActiveByParent(parentThreadId)).toBe(1);

          // Cancelling the sole queued follow-up on a paused child thread should unpause the queue.
          db.update(threadInputs).set({ status: "cancelled", updatedAt: restartAt })
            .where(eq(threadInputs.id, "inp-restart-auto")).run();
          db.insert(threadInputs).values({
            id: "inp-paused-followup",
            threadId: childThreadId,
            sourceKind: "user",
            continuationJson: null,
            prompt: "排队追问",
            attachmentsJson: [],
            deliveryMode: "queue",
            status: "queued",
            position: 4,
            createdAt: restartAt,
            updatedAt: restartAt,
          }).run();
          db.insert(delegations).values({
            id: "del-queued-1",
            parentThreadId,
            parentRunId,
            childThreadId,
            depth: 1,
            requestKey: "follow-up:inp-paused-followup",
            payloadHash: "hash-queued",
            followUpInputId: "inp-paused-followup",
            boundRunId: null,
            shortHandle: "d3",
            status: "queued",
            requestedTargetJson: JSON.stringify({ instanceId: "codex-default", model: "gpt-5.3-codex" }),
            createdAt: restartAt,
            updatedAt: restartAt,
          }).run();
          db.update(threads).set({ queueState: "paused", queuePauseReason: "preflight_failed" })
            .where(eq(threads.id, childThreadId)).run();

          const cancelled = store.cancelDelegationCas("del-queued-1", restartAt);
          expect(cancelled?.status).toBe("cancelled");
          const child = db.select().from(threads).where(eq(threads.id, childThreadId)).get();
          expect(child?.queueState).toBe("active");
          expect(child?.queuePauseReason).toBeNull();
        }),
      ),
    );
  });

  function seedDisposition(db: SqliteDb) {
    const at = "2026-12-18T00:00:00.000Z";
    const { parentThreadId, parentRunId } = seedParentThreadAndRun(db, at);
    const store = createDelegationStore(db);

    const admitted = store.admit({
      parentThreadId,
      parentRunId,
      requestKey: "rk-disp-1",
      payloadHash: "hash-disp-1",
      prompt: "研究任务",
      requestedTarget: { instanceId: "codex-default", model: "gpt-5.3-codex" },
      firstContext: makeFirstContext("read-only"),
      at,
    });
    const delId = admitted.delegation.id;
    return { store, admitted, delId, parentRunId, at };
  }

  it("blocks unsettled dispositions", async () => {
    const dir = createTempDir("workloom-disposition-");
    const dbPath = join(dir, "host-state.sqlite");
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const db = yield* openSqliteDatabaseScoped({ dbPath, migrationsFolder });
          const { store, delId, at } = seedDisposition(db);
          // Unsettled delegation cannot be adopted or rejected.
          expect(() => store.recordResultDisposition(delId, { disposition: "adopted" }, at)).toThrow("Runtime:PolicyNotAllowed");
          expect(() => store.recordResultDisposition(delId, { disposition: "rejected" }, at)).toThrow("Runtime:PolicyNotAllowed");
        }),
      ),
    );
  });

  it("allows rejection but not adoption after interruption", async () => {
    const dir = createTempDir("workloom-disposition-");
    const dbPath = join(dir, "host-state.sqlite");
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const db = yield* openSqliteDatabaseScoped({ dbPath, migrationsFolder });
          const { store, delId, at } = seedDisposition(db);
          // Interrupted (non-completed) delegation cannot be adopted, but can be rejected.
          db.update(delegations).set({ status: "interrupted", settledAt: at, updatedAt: at })
            .where(eq(delegations.id, delId)).run();
          expect(() => store.recordResultDisposition(delId, { disposition: "adopted" }, at)).toThrow("Runtime:PolicyNotAllowed");
          expect(store.recordResultDisposition(delId, { disposition: "rejected", note: "interrupted" }, at)?.disposition).toBe("rejected");
        }),
      ),
    );
  });

  it.each(["later", "same millisecond"])("persists adoption and child ledger attribution (%s)", async timing => {
    const dir = createTempDir("workloom-disposition-");
    const dbPath = join(dir, "host-state.sqlite");
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const db = yield* openSqliteDatabaseScoped({ dbPath, migrationsFolder });
          const { store, admitted, delId, parentRunId, at } = seedDisposition(db);
          db.update(delegations).set({ status: "interrupted", settledAt: at, updatedAt: at })
            .where(eq(delegations.id, delId)).run();
          store.recordResultDisposition(delId, { disposition: "rejected", note: "interrupted" }, at);
          const adoptedAt = timing === "same millisecond" ? at : "2026-12-18T00:00:01.000Z";
          db.update(delegations).set({ status: "completed", settledAt: at, updatedAt: at })
            .where(eq(delegations.id, delId)).run();
          const adopted = store.recordResultDisposition(delId, {
            disposition: "adopted",
            note: "accepted",
          }, adoptedAt, parentRunId);
          expect(adopted).toMatchObject({
            disposition: "adopted",
            note: "accepted",
            recordedAt: adoptedAt,
            recordedByRunId: parentRunId,
          });

          // Force UUID order to oppose insertion order for both timestamp cases.
          db.$client.prepare(`UPDATE delegation_audit_events
            SET id = CASE json_extract(payload_json, '$.disposition')
              WHEN 'rejected' THEN 'ffffffff-ffff-4fff-bfff-ffffffffffff'
              ELSE '00000000-0000-4000-8000-000000000000' END
            WHERE delegation_id = ? AND event_kind = 'result_disposition'`).run(delId);

          expect.soft(store.getById(delId)?.resultDisposition).toEqual(adopted);
          const facts = collaborationFacts(db.$client, [{ id: delId }], new Set(), new Map());
          expect.soft(facts.find(entry => entry.key === "delegation:" + delId)?.fact.disposition).toBe("adopted");

          // Verify real SQLite continuityLedger restores child delegation sourceKind (not raw "user").
          const readStore = createThreadReadStore(db);
          const childLedger = readStore.history.continuityLedger?.(admitted.delegation.childThreadId);
          expect(childLedger?.inputs).toHaveLength(1);
          expect(childLedger?.inputs[0]).toMatchObject({
            sourceKind: "delegation",
            delegationId: delId,
          });
          expect(childLedger?.inputs[0]?.acceptedSeq).toBeTypeOf("number");
        }),
      ),
    );
  });

  it("attributes late/mismatched compaction events by session/turn and deduplicates repeated compaction notifications", async () => {
    const dir = createTempDir("workloom-compaction-");
    const dbPath = join(dir, "host-state.sqlite");
    const at = "2026-12-18T00:00:00.000Z";

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const db = yield* openSqliteDatabaseScoped({ dbPath, migrationsFolder });
          const { parentThreadId, parentRunId } = seedParentThreadAndRun(db, at);
          const execution = createRuntimeExecutionStore(db);
          const readStore = createThreadReadStore(db);

          // Record an attempt with known providerTurnId="turn-1" on (codex-default, pt-1).
          execution.claimNext(at);
          const recorded = execution.recordIntent({
            threadId: parentThreadId,
            providerSessionId: "sess-1",
            attempt: {
              id: "att-1",
              runId: parentRunId,
              instanceId: "codex-default",
              providerThreadId: "pt-1",
              dispatchedAt: at,
              dispatch: { kind: "possiblyDelivered", loss: null },
              native: { kind: "unobserved" },
            },
          });
          expect(recorded).toBe(true);
          execution.recordFact({
            runId: parentRunId,
            attemptId: "att-1",
            fact: { kind: "terminal", turnId: "turn-1", startedAt: at, observedAt: at, endedAt: at, outcome: "completed" },
            at,
          });

          const notices: unknown[] = [];
          const state = {
            options: {
              store: execution,
              liveHub: { onNotice: (_t: string, n: unknown) => notices.push(n) },
            },
            now: () => at,
            makeAttemptId: () => "unused",
            activeAttempts: new Map(),
            sessionManager: undefined,
          } as unknown as ExecutorState;

          // 1. Late compaction event arriving AFTER turn settled (no active attempt) MUST persist and resolve att-1 via providerTurnId.
          yield* handleSessionEvent(state, {
            threadId: parentThreadId,
            instanceId: "codex-default",
            providerSessionId: "sess-1",
            providerThreadId: "pt-1",
            compactionObservation: "post_notification",
            owner: undefined,
            event: {
              type: "compaction.updated",
              providerSessionId: "sess-1",
              providerThreadId: "pt-1",
              providerTurnId: "turn-1",
              compactionId: "cmp-1",
              phase: "completed",
              at,
            },
          });

          // 2. Duplicate Codex thread/compacted without compactionId on the SAME turn/attempt MUST deduplicate!
          yield* handleSessionEvent(state, {
            threadId: parentThreadId,
            instanceId: "codex-default",
            providerSessionId: "sess-1",
            providerThreadId: "pt-1",
            compactionObservation: "post_notification",
            owner: undefined,
            event: {
              type: "compaction.updated",
              providerSessionId: "sess-1",
              providerThreadId: "pt-1",
              providerTurnId: "turn-1",
              phase: "completed",
              at: "2026-12-18T00:00:01.000Z",
            },
          });

          // 3. Compaction event with unknown providerTurnId while another attempt is active MUST NOT misattribute to active attempt.
          state.activeAttempts.set("att-other", {
            attemptId: "att-other",
            runId: "run-other",
            threadId: parentThreadId,
            providerId: "codex-default",
            providerSessionId: "sess-1",
            providerThreadId: "pt-1",
            providerTurnId: "turn-99",
            compactionObservation: "post_notification",
          } as never);
          yield* handleSessionEvent(state, {
            threadId: parentThreadId,
            instanceId: "codex-default",
            providerSessionId: "sess-1",
            providerThreadId: "pt-1",
            compactionObservation: "post_notification",
            owner: { runId: "run-other", attemptId: "att-other" },
            event: {
              type: "compaction.updated",
              providerSessionId: "sess-1",
              providerThreadId: "pt-1",
              providerTurnId: "turn-unknown",
              compactionId: "cmp-unknown",
              phase: "completed",
              at: "2026-12-18T00:00:02.000Z",
            },
          });

          const snap = readStore.snapshot(parentThreadId);
          const compactions = (snap?.systemMarkers ?? [])
            .map(entry => entry.marker)
            .filter(marker => marker.markerKind === "context_compaction");
          expect(compactions).toHaveLength(2);
          expect(compactions[0]).toMatchObject({
            instanceId: "codex-default",
            providerThreadId: "pt-1",
            runId: parentRunId,
            attemptId: "att-1",
            compactionId: "cmp-1",
            phase: "completed",
          });
          expect(compactions[1]).toMatchObject({
            instanceId: "codex-default",
            providerThreadId: "pt-1",
            compactionId: "cmp-unknown",
            phase: "completed",
          });
          expect(compactions[1]?.runId).toBeUndefined();
          expect(compactions[1]?.attemptId).toBeUndefined();
          expect(notices).toHaveLength(2);
          expect(db.select().from(threadEvents).where(eq(threadEvents.threadId, parentThreadId)).all().length).toBeGreaterThan(0);
        }),
      ),
    );
  });
});
