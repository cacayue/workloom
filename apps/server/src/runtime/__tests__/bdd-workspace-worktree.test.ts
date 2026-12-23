import { existsSync, statSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Effect, Queue } from "effect";
import { expect, it } from "vitest";
import { browseDirectories, expandHomePath } from "../filesystem.ts";
import { finishTurn, post, projectThread, readFrames, withHost } from "./host-harness.testkit.ts";

it("pauses a queued input when its directory vanishes and resumes that same input", () => withHost(async ({ url, repo, provider }) => {
  await projectThread(url, repo);
  const turn = await Effect.runPromise(Queue.take(provider.started));
  const queued = await post(url, "/api/threads/t/send", { commandId: "next", prompt: "next", deliveryMode: "queue" });
  const snapshot = () => fetch(url + "/api/threads/t").then(r => r.json());
  const abort = new AbortController();
  try {
    const next = await readFrames(url + "/api/threads/t/stream?afterSeq=" + (await snapshot()).throughSeq, abort.signal);
    renameSync(repo, repo + "-away");
    await finishTurn(provider, turn);
    let frame;
    do { frame = await next(); } while (frame.entry?.change?.thread?.queueState !== "paused");
    expect((await snapshot()).thread.queuePauseReason).toBe("preflight_failed");
    renameSync(repo + "-away", repo);
    expect(await post(url, "/api/threads/t/resume", { commandId: "resume" })).toEqual({ kind: "resumed_queue", inputId: queued.receipt.inputId });
    expect((await Effect.runPromise(Queue.take(provider.started))).prompt).toBe("next");
  } finally { abort.abort(); }
}));

it("reads the summary and patch of the same working-tree edit", () => withHost(async ({ url, repo }) => {
  await projectThread(url, repo);
  writeFileSync(join(repo, "note.txt"), "edited\n");
  const diff = url + "/api/threads/t/diff/";
  expect(await fetch(diff + "summary?scope=working").then(r => r.json())).toMatchObject({
    kind: "ready", summary: { files: [{ path: "note.txt", status: "untracked", additions: 1 }] },
  });
  expect(await fetch(diff + "patch?scope=working&path=note.txt").then(r => r.json())).toMatchObject({ path: "note.txt", patch: expect.stringContaining("+edited") });
}));

it("expands home, rejects relative paths and distinguishes files from directories", async () => {
  expect(expandHomePath("~")).toBe(process.env.HOME);
  expect(() => expandHomePath("relative")).toThrow("Workspace:InvalidPath");
  expect((await browseDirectories(import.meta.filename)).status).toBe("notDirectory");
});

it("retains thread history after removing its finished isolated worktree", () => withHost(async ({ url, repo, provider }) => {
  const launch = await projectThread(url, repo, true);
  const turn = await Effect.runPromise(Queue.take(provider.started));
  const abort = new AbortController();
  try {
    const snapshot = () => fetch(url + "/api/threads/t").then(r => r.json());
    const next = await readFrames(url + "/api/threads/t/stream?afterSeq=" + (await snapshot()).throughSeq, abort.signal);
    await finishTurn(provider, turn);
    while ((await next()).type !== "live.terminal") { /* consume through terminal */ }
    const path = "/api/projects/" + launch.thread.projectId + "/worktree-slots/" + launch.thread.worktreeId;
    const slots = await fetch(url + "/api/projects/" + launch.thread.projectId + "/worktree-slots").then(r => r.json());
    const { checkoutPath } = slots.find((slot: { id: string }) => slot.id === launch.thread.worktreeId);
    expect(statSync(checkoutPath).isDirectory()).toBe(true);
    await post(url, path + "/remove", { force: false, deleteMergedBranch: false });
    expect(existsSync(checkoutPath)).toBe(false);
    expect((await snapshot()).runs).toEqual([expect.objectContaining({ id: turn.runId })]);
  } finally { abort.abort(); }
}));
