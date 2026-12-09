import type { IncomingMessage } from "node:http";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { browseDirectories, expandHomePath } from "../filesystem.ts";
import { RuntimeError } from "../../shared/runtime-errors.ts";
import { guardLocalFilesystemRead } from "../../transport/http/write-guard.ts";

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "workloom-fs-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map(dir => rm(dir, { recursive: true, force: true })));
});

describe("expandHomePath", () => {
  it("expands standalone ~ and ~/subpath to homedir", () => {
    const home = homedir();
    expect(expandHomePath("~")).toBe(home);
    expect(expandHomePath("~/Workspaces/app")).toBe(join(home, "Workspaces/app"));
  });

  it("rejects relative paths, empty strings, and NUL bytes", () => {
    expect(() => expandHomePath("")).toThrowError(RuntimeError);
    expect(() => expandHomePath("relative/path")).toThrowError(RuntimeError);
    expect(() => expandHomePath("/tmp/bad\0path")).toThrowError(RuntimeError);
  });
});

describe("browseDirectories", () => {
  it("lists only directories and valid symlinked directories in natural order", async () => {
    const root = await makeTempDir();
    const targetDir = join(root, "target-real");
    await mkdir(join(root, "dir-10"));
    await mkdir(join(root, "dir-2"));
    await mkdir(targetDir);
    await writeFile(join(root, "plain-file.txt"), "hello");
    await symlink(targetDir, join(root, "link-to-dir"));
    await symlink(join(root, "plain-file.txt"), join(root, "link-to-file"));
    await symlink(join(root, "does-not-exist"), join(root, "broken-link"));

    const res = await browseDirectories(root);
    expect(res.status).toBe("ready");
    expect(res.currentPath).toBe(root);
    expect(res.entries.map(e => e.name)).toEqual(["dir-2", "dir-10", "link-to-dir", "target-real"]);
  });

  it("returns missing and notDirectory statuses without throwing", async () => {
    const root = await makeTempDir();
    const filePath = join(root, "file.txt");
    await writeFile(filePath, "x");

    const missing = await browseDirectories(join(root, "nope"));
    expect(missing.status).toBe("missing");
    expect(missing.entries).toEqual([]);

    const notDir = await browseDirectories(filePath);
    expect(notDir.status).toBe("notDirectory");
    expect(notDir.entries).toEqual([]);
  });

  it("allows browsing filesystem root with null parentPath", async () => {
    const res = await browseDirectories("/");
    expect(res.status).toBe("ready");
    expect(res.parentPath).toBeNull();
  });
});

describe("guardLocalFilesystemRead", () => {
  const fakeReq = (headers: Record<string, string | undefined>, url = "/api/filesystem/directories?path=~"): IncomingMessage =>
    ({ url, headers }) as unknown as IncomingMessage;

  it("allows loopback and same-origin requests", () => {
    expect(() => guardLocalFilesystemRead(fakeReq({ "sec-fetch-site": "same-origin", origin: "http://127.0.0.1:5173" }))).not.toThrow();
    expect(() => guardLocalFilesystemRead(fakeReq({ origin: "http://localhost:3775" }))).not.toThrow();
    expect(() => guardLocalFilesystemRead(fakeReq({}))).not.toThrow();
  });

  it("blocks cross-site and non-loopback origins", () => {
    expect(() => guardLocalFilesystemRead(fakeReq({ "sec-fetch-site": "cross-site" }))).toThrow("Forbidden");
    expect(() => guardLocalFilesystemRead(fakeReq({ origin: "https://evil.example.com" }))).toThrow("Forbidden");
    expect(() => guardLocalFilesystemRead(fakeReq({ origin: "http://192.168.1.10:5173" }))).toThrow("Forbidden");
  });
});
