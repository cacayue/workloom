import { createServer } from "node:http";
import { mkdtemp, mkdir, rm, symlink, truncate, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, afterAll, expect, it } from "vitest";
import { serveWorkspaceFile } from "./workspace-files.ts";

const dir = await mkdtemp(join(tmpdir(), "workloom-download-"));
const root = join(dir, "workspace");
const server = createServer((req, res) => { void serveWorkspaceFile(req, res, async () => root); });
let base: string;
beforeAll(async () => {
  await mkdir(root);
  await writeFile(join(root, "资料.bin"), Buffer.from([0, 1, 255]));
  await writeFile(join(dir, "outside"), "private");
  await symlink(join(dir, "outside"), join(root, "escape"));
  await writeFile(join(root, "large"), "");
  await truncate(join(root, "large"), 50 * 1024 * 1024 + 1);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing listener");
  base = `http://127.0.0.1:${address.port}/api/threads/test/workspace-file/download?`;
});
afterAll(async () => {
  await new Promise<void>(resolve => server.close(() => resolve()));
  await rm(dir, { recursive: true });
});
it("streams the original bytes with a UTF-8 attachment name", async () => {
  const res = await fetch(base + new URLSearchParams({ path: "资料.bin" }));
  expect(res.status).toBe(200);
  expect(res.headers.get("content-disposition")).toBe(`attachment; filename="__.bin"; filename*=UTF-8''${encodeURIComponent("资料.bin")}`);
  expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([0, 1, 255]));
});
it.each([["../outside", 403], ["escape", 403], ["large", 413], ["missing", 404]] as const)("rejects %s", async (path, status) => {
  expect((await fetch(base + new URLSearchParams({ path }))).status).toBe(status);
});
