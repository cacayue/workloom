import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { FirstExecutionContext } from "@workloom/contracts";
import * as Effect from "effect/Effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HOST_STATE_BASELINE_USER_VERSION } from "../../host-state-db.ts";
import { openSqliteDatabaseScoped, type SqliteDb } from "../../sqlite.ts";
import { createDelegationStore, DelegationAdmissionError } from "../delegation-store.ts";
import { createRuntimeExecutionStore } from "../execution-store.ts";
import { createSendCommandStore } from "../runtime-store.ts";
import { threadInputs, threads } from "../schema.ts";
import { createWorkspaceStore } from "../workspace-store.ts";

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

describe("F1-A delegation-store & v8 schema", () => {
  it("applies v8 migration cleanly with triggers and delegation_result constraints", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const db = yield* openSqliteDatabaseScoped({ dbPath: ":memory:", migrationsFolder });
          const version = db.$client.prepare("PRAGMA user_version").get()?.user_version;
          expect(version).toBe(HOST_STATE_BASELINE_USER_VERSION);
          expect(version).toBe(8);

          const triggers = db.$client
            .prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' ORDER BY name")
            .all()
            .map(r => String(r.name));
          expect(triggers).toContain("ledger_input_insert");
          expect(triggers).toContain("ledger_input_update");

          const at = "2026-12-13T08:00:00.000Z";
          const { parentThreadId, parentRunId } = seedParentThreadAndRun(db, at);

          // delegation_result must use delivery_mode = 'queue' (steer is forbidden by CHECK constraint).
          expect(() =>
            db.insert(threadInputs).values({
              id: "input-bad-steer",
              threadId: parentThreadId,
              sourceKind: "delegation_result",
              continuationJson: null,
              delegationId: "del-1",
              delegationMetaJson: { delegationId: "del-1", boundRunId: parentRunId, boundAttemptId: null },
              deliveryMode: "steer",
              status: "queued",
              position: 1,
              prompt: "result pointer",
              attachmentsJson: [],
              createdAt: at,
              updatedAt: at,
            }).run(),
          ).toThrow(/Failed query: insert into "thread_inputs"/);

          // Unique delegation_id prevents duplicate result inputs for the same delegation.
          db.insert(threadInputs).values({
            id: "input-ok-1",
            threadId: parentThreadId,
            sourceKind: "delegation_result",
            continuationJson: null,
            delegationId: "del-1",
            delegationMetaJson: { delegationId: "del-1", boundRunId: parentRunId, boundAttemptId: null },
            deliveryMode: "queue",
            status: "queued",
            position: 1,
            prompt: "result pointer",
            attachmentsJson: [],
            createdAt: at,
            updatedAt: at,
          }).run();

          expect(() =>
            db.insert(threadInputs).values({
              id: "input-dup-2",
              threadId: parentThreadId,
              sourceKind: "delegation_result",
              continuationJson: null,
              delegationId: "del-1",
              delegationMetaJson: { delegationId: "del-1", boundRunId: parentRunId, boundAttemptId: null },
              deliveryMode: "queue",
              status: "queued",
              position: 2,
              prompt: "duplicate pointer",
              attachmentsJson: [],
              createdAt: at,
              updatedAt: at,
            }).run(),
          ).toThrow(/Failed query: insert into "thread_inputs"/);
        }),
      ),
    );
  });

  it("enforces idempotent replay, request_key conflict, max_depth = 1, and readOnly send blocking", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const db = yield* openSqliteDatabaseScoped({ dbPath: ":memory:", migrationsFolder });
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
            beforeFingerprint: "fp-before-1",
            at,
          };

          const first = store.admit(baseInput);
          expect(first.kind).toBe("admitted");
          expect(first.delegation.shortHandle).toBe("d1");
          expect(first.delegation.depth).toBe(1);
          expect(first.delegation.status).toBe("queued");

          // Same requestKey + same payloadHash returns the exact same short handle.
          const replayed = store.admit(baseInput);
          expect(replayed.kind).toBe("replayed");
          expect(replayed.delegation.id).toBe(first.delegation.id);
          expect(replayed.delegation.shortHandle).toBe("d1");

          // Same requestKey + different payloadHash is rejected.
          expect(() => store.admit({ ...baseInput, payloadHash: "hash-b" })).toThrowError(DelegationAdmissionError);
          try {
            store.admit({ ...baseInput, payloadHash: "hash-b" });
          } catch (error) {
            expect((error as DelegationAdmissionError).code).toBe("request_key_conflict");
          }

          // max_depth = 1: child thread cannot spawn another delegation.
          try {
            store.admit({
              ...baseInput,
              parentThreadId: first.delegation.childThreadId,
              parentRunId: first.delegation.boundRunId!,
              requestKey: "req-grandchild",
            });
            expect.fail("expected slot_or_depth_limit");
          } catch (error) {
            expect(error).toBeInstanceOf(DelegationAdmissionError);
            expect((error as DelegationAdmissionError).code).toBe("slot_or_depth_limit");
          }

          // Only an admitted managed child can pass the send gateway; raw sends cannot bypass the ledger.
          const workspaceStore = createWorkspaceStore(db);
          expect(workspaceStore.readBinding(first.delegation.childThreadId, "send").binding.projectId).toBeNull();
          db.insert(threads).values({ id: "observer", parentThreadId, readOnly: true,
            title: "Native observation", createdAt: at, updatedAt: at }).run();
          expect(() => workspaceStore.readBinding("observer", "send")).toThrow("Thread:ReadOnly");
          expect(first.delegation.writeScope).toBe("read-only");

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
});
