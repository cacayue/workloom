import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { z } from "zod";
import { isInsideRoot } from "./workspace-skills-refs.ts";
import { openWorkspaceFile } from "./workspace-file-guard.ts";

export const publishSchema = z.strictObject({
  name: z.string().min(1).max(128), directory: z.string().min(1),
  route: z.string().regex(/^[?#][^\s]*$/).exactOptional(),
});
const metadata = z.object({ entry: z.enum(["index.html", "iframe.html"]), runId: z.string(), name: z.string(), createdAt: z.string(), route: z.string() });
export class JobPreviews {
  private readonly base: string;
  constructor(base: string) { this.base = base; }
  private folder(thread: string) {
    if (!thread) throw new Error("Missing preview owner");
    return join(this.base, "job-previews", Buffer.from(thread).toString("base64url"));
  }
  async removeThread(thread: string) {
    await rm(this.folder(thread), { recursive: true, force: true });
  }
  owns(thread: string, root: string) {
    return isInsideRoot(this.folder(thread), root);
  }
  async list(thread: string) {
    const folder = this.folder(thread);
    const ids = await readdir(folder).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return [];
      throw error;
    });
    return Promise.all(ids.filter(id => z.uuid().safeParse(id).success).map(async id => {
      const data = metadata.parse(JSON.parse(await readFile(join(folder, id, "info.json"), "utf8")));
      return { id, ...data };
    }));
  }
  root(thread: string, id: string) { return join(this.folder(thread), id, "files"); }

  async publish(thread: string, runId: string, cwd: string, input: z.infer<typeof publishSchema>, check: () => void) {
    const source = await realpath(resolve(cwd, input.directory));
    const folder = this.folder(thread);
    if (!isInsideRoot(await realpath(cwd), source) || isInsideRoot(source, folder)) throw new Error("Invalid preview directory");
    const id = randomUUID();
    const temp = join(folder, "." + id);
    let bytes = 0;
    let count = 0;
    async function copy(path: string) {
      const destination = join(temp, "files", path);
      await mkdir(destination, { recursive: true, mode: 0o700 });
      for (const item of await readdir(join(source, path), { withFileTypes: true })) {
        if (item.name.startsWith(".")) continue;
        if (++count > 5000) throw new Error("Too many assets");
        const child = join(path, item.name);
        if (item.isDirectory()) await copy(child);
        else {
          if (!item.isFile()) throw new Error("Unsupported asset");
          const file = await openWorkspaceFile(source, child);
          try {
            bytes += file.info.size;
            if (bytes > 256 * 1024 * 1024) throw new Error("Preview too large");
            await writeFile(join(destination, item.name), await file.handle.readFile(), { mode: 0o600 });
          } finally { await file.handle.close(); }
        }
      }
    }
    try {
      await copy("");
      const route = new URLSearchParams(input.route);
      const story = route.get("path")?.match(/^\/story\/([\w-]+)$/)?.[1];
      const file = story ? "iframe.html" : "index.html";
      if (story) {
        const index = JSON.parse(await readFile(join(temp, "files", "index.json"), "utf8"));
        if (!Object.hasOwn(index.entries, story)) throw new Error("Story not found");
        route.delete("path");
        route.set("id", story);
        route.set("viewMode", "story");
      }
      const entry = await openWorkspaceFile(join(temp, "files"), file);
      await entry.handle.close();
      const data = { entry: file, runId, name: input.name, route: story ? "?" + route.toString() : input.route ?? "", createdAt: new Date().toISOString() };
      await writeFile(join(temp, "info.json"), JSON.stringify(data));
      check();
      await rename(temp, join(folder, id));
      return { id, ...data };
    } catch (error) {
      await rm(temp, { recursive: true, force: true });
      throw error;
    }
  }
}
