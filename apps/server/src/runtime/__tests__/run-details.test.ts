import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { it } from "@effect/vitest";
import { Effect, Queue } from "effect";
import { expect } from "vitest";
import { createHostProgram } from "../../host-program.ts";
import { runtimePaths } from "../../shared/runtime-paths.ts";
import { fakeProvider } from "./fake-provider.testkit.ts";
import { finishTurn, post } from "./host-harness.testkit.ts";

it.live("keeps a trimmed refusal's orphan admission end out of a later run reusing the command", () =>
  Effect.scoped(Effect.gen(function* () {
    const root = yield* Effect.acquireRelease(Effect.sync(() => mkdtempSync(join(tmpdir(), "run-details-"))),
      dir => Effect.sync(() => rmSync(dir, { recursive: true, force: true })));
    const repo = join(root, "repo");
    mkdirSync(repo);
    const paths = runtimePaths({ WORKLOOM_HOME: root }, repo);
    const directory = join(root, "diagnostics");
    mkdirSync(directory);
    const first = randomUUID(), second = randomUUID(), success = randomUUID();
    const threadId = randomUUID(), commandId = randomUUID();
    const provider = fakeProvider();
    const runId = yield* Effect.scoped(Effect.gen(function* () {
      const { url, measurementStatus } = yield* createHostProgram(paths, 0, provider.driver, undefined, directory);
      const launch = (requestId: string, projectId: string) => fetch(url + "/api/threads/launch", {
        method: "POST", headers: { "content-type": "application/json", "x-workloom-request-id": requestId },
        body: JSON.stringify({ threadId, commandId, prompt: "first",
          selection: { instanceId: "codex", model: "test" }, policy: { runtimeMode: "auto" },
          binding: { projectId, worktreeId: null } }),
      });
      yield* Effect.promise(async () => {
        using db = new DatabaseSync(paths.dbPath, { readOnly: true });
        for (const id of [first, second]) {
          const response = await launch(id, "missing");
          expect(response.status).toBe(409);
          expect(await response.text()).toContain("Runtime:WorktreeUnavailable");
          expect(db.prepare("SELECT * FROM command_receipts").all()).toEqual([]);
          expect(db.prepare("SELECT * FROM runs").all()).toEqual([]);
        }
        const project = await post(url, "/api/projects", { name: "Demo", workspaceRoot: repo });
        const response = await launch(success, project.id);
        expect(response.ok, await response.text()).toBe(true);
      });
      const turn = yield* Queue.take(provider.started);
      yield* Effect.promise(async () => {
        await finishTurn(provider, turn);
        using db = new DatabaseSync(paths.dbPath, { readOnly: true });
        await expect.poll(() => db.prepare("SELECT status FROM runs WHERE id=?").get(turn.runId)?.status).toBe("succeeded");
        // Host shutdown discards queued measurements, even after the Run has settled.
        await expect.poll(() => {
          const status = measurementStatus?.();
          if (!status?.available) return status;
          using diagnostics = new DatabaseSync(join(directory, "measurements.db"), { readOnly: true });
          const point = diagnostics.prepare(
            "SELECT id FROM points WHERE source='runtime' AND request_id=? AND stage=? AND edge=?"
          );
          return {
            firstRejected: point.get(first, "rejected", "point"),
            secondRejected: point.get(second, "rejected", "point"),
            orphanEnd: point.get(first, "admission", "end"),
            accepted: point.get(success, "accepted", "point"),
            validEnd: point.get(success, "admission", "end"),
          };
        }).toEqual({
          firstRejected: expect.anything(), secondRejected: expect.anything(), orphanEnd: expect.anything(),
          accepted: expect.anything(), validEnd: expect.anything(),
        });
      });
      return turn.runId;
    }));

    using points = new DatabaseSync(join(directory, "measurements.db"));
    const observation = (request: string, stage: string, edge: string) => points.prepare(
      "SELECT id, event_id, received_ms FROM points WHERE request_id=? AND source='runtime' AND stage=? AND edge=?"
    ).get(request, stage, edge);
    const refusal = (id: string) => {
      const row = observation(id, "rejected", "point")!;
      return { stage: "rejected", reason: "Runtime:WorktreeUnavailable", observed_at_ms: row.received_ms };
    };
    const rejected = [refusal(first), refusal(second)];
    const orphan = observation(first, "admission", "end")!;
    const valid = observation(success, "admission", "end")!;
    expect(observation(success, "accepted", "point")).toBeDefined();

    const verify = (trimmed: boolean) => Effect.scoped(Effect.gen(function* () {
      const { queryRunDetails } = yield* createHostProgram(paths, 0, fakeProvider().driver, undefined, directory);
      yield* Effect.promise(async () => {
        using db = new DatabaseSync(paths.dbPath, { readOnly: true });
        const input = String(db.prepare("SELECT input_id FROM runs WHERE id=?").get(runId)!.input_id);
        const version = () => db.prepare("PRAGMA data_version").get();
        const before = version();
        for (const [by, id] of [["command", commandId], ["thread", threadId], ["input", input], ["run", runId]] as const) {
          const page = await queryRunDetails({ by, id }, undefined, 500);
          expect(page.hasMore).toBe(false);
          const events = page.entries.flatMap(entry => "point" in entry ? [entry.point] : []);
          const facts = page.entries.flatMap(entry => "fact" in entry ? [entry.fact] : []);
          expect(events.filter(p => p.requestId === first || p.requestId === second),
            by + " → " + runId + ", orphan " + orphan.event_id).toEqual([]);
          expect(events.map(p => p.eventId), by + (trimmed ? ' trimmed' : ' full')).toContain(valid.event_id);
          expect(facts).toContainEqual(expect.objectContaining({ id: runId, input_id: input, status: "succeeded" }));
          expect(facts.filter(f => f.stage === "rejected")).toEqual(by === "command" ? rejected.slice(Number(trimmed)) : []);
          expect(page.gaps.includes("transport_unresolved")).toBe(trimmed);
        }
        expect(version()).toEqual(before);
      });
    }));
    yield* verify(false);
    points.prepare("DELETE FROM points WHERE id <= ?").run(observation(first, "rejected", "point")!.id!);
    expect(points.prepare("SELECT event_id FROM points WHERE source='runtime' AND request_id=?").all(first)).toEqual([{ event_id: orphan.event_id }]);
    yield* verify(true);
  })));
