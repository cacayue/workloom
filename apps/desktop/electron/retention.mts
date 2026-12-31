import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync,
  realpathSync, renameSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { z } from "zod";

const version = z.string().regex(/^\d+\.\d+\.\d+-dev\.\d+\.g[\da-f]{8}(?:\.dirty)?$/);
const registry = z.strictObject({
  current: version.optional(),
  verified: z.array(version),
  pins: z.array(version),
  builds: z.array(z.strictObject({ version, stamp: z.string() })),
  failure: z.strictObject({ name: z.string().regex(/^failed-[a-f0-9-]{36}$/), stamp: z.string() }).optional(),
});
type Registry = z.infer<typeof registry>;

// Refuse to rotate a directory after replacement, user edits or added files.
function inventory(root: string) {
  let bytes = 0;
  const entries: string[] = [];
  function visit(path: string) {
    const s = lstatSync(path, { bigint: true });
    if (!s.isDirectory() && (!s.isFile() || s.nlink !== 1n)) throw Error("Unexpected entry: " + path);
    bytes += Number(s.blocks) * 512;
    entries.push(JSON.stringify([path.slice(root.length), String(s.dev), String(s.ino), String(s.size), String(s.mtimeNs), s.mode.toString()]));
    if (s.isDirectory()) for (const name of readdirSync(path).sort()) visit(join(path, name));
  }
  visit(root);
  return { stamp: entries.join("\n"), bytes };
}

function unused(path: string) {
  const result = spawnSync("lsof", ["-nP", "-Fp", "+D", path], { encoding: "utf8", timeout: 10000 });
  return result.status === 1 && !result.stdout && !result.stderr.replace(
    /lsof: WARNING: can't stat\(\) \S+ file system (\/[^\n]+)\n\s*Output information may be incomplete\.\n/g,
    (warning, mount: string) => (path + "/").startsWith(mount + "/") || (mount + "/").startsWith(path + "/") ? warning : "");
}

async function locked(output: string, run: (state: Registry, save: () => void) => void) {
  if (realpathSync(output) !== output) throw Error("Expected a local desktop output directory");
  const file = join(output, ".retention.json");
  // Linux releases this abstract socket even if the packager is killed.
  const { dev, ino } = lstatSync(output, { bigint: true });
  const lock = createServer(socket => socket.destroy());
  const deadline = performance.now() + 60_000;
  for (;;) {
    try {
      lock.listen("\0workloom-pack-" + dev + "-" + ino);
      await once(lock, "listening");
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EADDRINUSE" || performance.now() >= deadline) throw error;
      await delay(100);
    }
  }
  try {
    const state = existsSync(file) ? registry.parse(JSON.parse(readFileSync(file, "utf8"))) :
      { verified: [], pins: [], builds: [] };
    run(state, () => {
      const tmp = file + "." + randomUUID();
      writeFileSync(tmp, JSON.stringify(registry.parse(state)), { flag: "wx", mode: 0o600, flush: true });
      renameSync(tmp, file);
    });
  } finally { lock.close(); }
}

function protection(state: Registry, id: string) {
  if (state.current === id) return "current";
  if (state.pins.includes(id)) return "pinned";
  if (state.verified.filter(v => v !== state.current).slice(0, 2).includes(id)) return "rollback";
  return null;
}

function unchanged(path: string, stamp: string) {
  try { return inventory(path).stamp === stamp; }
  catch { return false; }
}

function rotate(output: string, state: Registry, save: () => void) {
  for (const item of [...state.builds].slice(1)) {
    const path = join(output, item.version);
    if (protection(state, item.version) || !unchanged(path, item.stamp) || !unused(path)) continue;
    if (!unchanged(path, item.stamp)) continue;
    rmSync(path, { recursive: true });
    state.builds = state.builds.filter(entry => entry !== item);
    state.verified = state.verified.filter(id => id !== item.version);
    save();
  }
}

// Build in private staging. Only publication and role changes serialize.
export async function publishDevelopment(output: string, id: string, source: string, files: string[], signal: AbortSignal) {
  version.parse(id);
  await locked(output, (state, save) => {
    signal.throwIfAborted();
    const dest = join(output, id);
    const old = state.builds.find(entry => entry.version === id);
    if (old) {
      if (protection(state, id) || !unchanged(dest, old.stamp) || !unused(dest))
        throw Error("Protected or modified development build: " + dest);
      if (!unchanged(dest, old.stamp)) throw Error("Build changed during publication: " + dest);
    } else {
      if (existsSync(dest)) throw Error("Unmanaged version already exists; refusing to replace " + dest);
      mkdirSync(dest);
    }
    const backup = join(source, "previous");
    mkdirSync(backup);
    const moved: string[] = [];
    try {
      for (const name of files) {
        const path = join(dest, name);
        if (old && existsSync(path)) renameSync(path, join(backup, name));
        renameSync(join(source, name), path);
        moved.push(name);
      }
      const stamp = inventory(dest).stamp;
      state.builds = [{ version: id, stamp }, ...state.builds.filter(entry => entry !== old)];
      state.verified = state.verified.filter(v => v !== id);
      save();
    } catch (error) {
      for (const name of moved) renameSync(join(dest, name), join(source, name));
      for (const name of readdirSync(backup)) renameSync(join(backup, name), join(dest, name));
      if (!old) rmdirSync(dest);
      throw error;
    }
    try { rotate(output, state, save); }
    catch (error) { console.warn("Build published; retention incomplete", error); }
  });
}

export async function finishStage(output: string, staging: string, failure?: { error: unknown }) {
  await locked(output, (state, save) => {
    const previous = state.failure;
    if (failure) {
      const name = "failed-" + randomUUID();
      const error = failure.error;
      writeFileSync(join(output, name + ".log"), error instanceof Error ? error.stack ?? error.message : String(error),
        { flag: "wx", mode: 0o600 });
      const path = join(output, name);
      renameSync(staging, path);
      console.error("Packaging failure retained:", path);
      state.failure = { name, stamp: inventory(path).stamp };
    } else {
      rmSync(staging, { recursive: true });
      delete state.failure;
    }
    save();
    if (previous) {
      const path = join(output, previous.name);
      if (unchanged(path, previous.stamp) && unused(path) && unchanged(path, previous.stamp))
        rmSync(path, { recursive: true });
      else console.warn("Retained changed or occupied failure:", path);
    }
  });
}

if (import.meta.main) {
  const output = resolve(import.meta.dirname, "../../../.local/desktop");
  const [action = "list", id, ...extra] = process.argv.slice(2);
  if (action === "list" && !existsSync(output)) process.exit(0);
  await locked(output, (state, save) => {
    if (action === "list") {
      for (const name of readdirSync(output).sort()) {
        if (name.startsWith(".")) continue;
        const item = state.builds.find(b => b.version === name);
        const path = join(output, name);
        try {
          const { bytes, stamp } = inventory(path);
          const reason = state.failure?.name === name ? "last failure" :
            !item ? "unmanaged" : item.stamp !== stamp ? "changed" :
            protection(state, name) ?? (item === state.builds[0] ? "latest" : unused(path) ? "eligible" : "busy/unknown");
          console.log(JSON.stringify({ path, bytes, reason }));
        } catch { console.log(JSON.stringify({ path, reason: "unknown" })); }
      }
      return;
    }
    const item = state.builds.find(entry => entry.version === id);
    if (!id || extra.length || !item || !unchanged(join(output, id), item.stamp))
      throw Error("Expected one unchanged, managed development version");
    if (action === "verify" || action === "current") {
      state.verified = [id, ...state.verified.filter(v => v !== id)];
      if (action === "current") state.current = id;
    } else if (action === "pin") state.pins = [...new Set([...state.pins, id])];
    else if (action === "unpin") state.pins = state.pins.filter(v => v !== id);
    else throw Error("Usage: desktop:retention list | current|verify|pin|unpin VERSION");
    save();
    console.log(action, id);
  });
}
