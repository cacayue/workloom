import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { Effect } from "effect";
import { ProviderSessionError, SESSION_ERROR_CODES, type ProviderAdapter, type ProviderSessionRuntime } from "@workloom/provider-core";
import type { ProviderInstanceConfig } from "@workloom/contracts";

// The Host owns stateDir exclusively. Only IDs are persisted, never launch config or environment.
const ledger = z.array(z.tuple([z.string(), z.object({
  generation: z.uuid(), bindings: z.array(z.tuple([z.string(), z.string()])),
})]));
type Entries = Map<string, z.infer<typeof ledger>[number][1]>;
const owners = new WeakMap<ProviderAdapter, { dir: string; generation: string | undefined }>();

function read(dir: string): Entries {
  try {
    return new Map(ledger.parse(JSON.parse(readFileSync(join(dir, "native-bindings.json"), "utf8"))));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return new Map();
    throw error;
  }
}

function write(dir: string, entries: Entries) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const path = join(dir, "native-bindings.json");
  const temp = path + "." + randomUUID();
  try {
    writeFileSync(temp, JSON.stringify([...entries]), { flag: "wx", mode: 0o600 });
    renameSync(temp, path);
  } finally {
    rmSync(temp, { force: true });
  }
}

export function compatibleConfig(a: ProviderInstanceConfig, b: ProviderInstanceConfig) {
  return a.driver === b.driver && isDeepStrictEqual(a.config ?? {}, b.config ?? {}) &&
    isDeepStrictEqual(a.environment ?? [], b.environment ?? []);
}

// Invalidate before publishing settings. A crash between renames must fail closed.
// With a failed rename the old settings still own the previous bindings.
export function stageBindingReplacement(dir: string, ids: readonly string[]) {
  if (!ids.length) return;
  const before = read(dir);
  const next = new Map(before);
  for (const id of ids) next.set(id, { generation: randomUUID(), bindings: [] });
  write(dir, next);
  return () => {
    // Other instances can finish creating sessions during checkpoint I/O.
    const current = read(dir);
    for (const id of ids) {
      const prior = before.get(id);
      if (prior) current.set(id, prior);
      else current.delete(id);
    }
    write(dir, current);
  };
}

export function attachBindings(dir: string, adapter: ProviderAdapter, replaced: boolean, previous?: ProviderAdapter) {
  const id = adapter.instanceId;
  let generation = read(dir).get(id)?.generation;
  if (replaced && (!previous || generation === owners.get(previous)?.generation)) {
    stageBindingReplacement(dir, [id]);
    generation = read(dir).get(id)?.generation;
  }
  // Fork creates a binding without going through ensureThread.
  const scoped: ProviderAdapter = {
    ...adapter,
    openSession: input => adapter.openSession(input).pipe(Effect.map(session => {
      const fork = session.forkThread;
      if (!fork) return session;
      const forkThread: NonNullable<ProviderSessionRuntime["forkThread"]> = request => {
        if (!acceptsBinding(scoped, request.threadId, request.providerThreadId))
          return Effect.fail(new ProviderSessionError({ code: SESSION_ERROR_CODES.InstanceMismatch, message: "原生绑定已失效" }));
        // A rewind installs the replacement only after the Host rechecks its sequence.
        if (request.targetThreadId === request.threadId) return fork(request);
        return fork(request).pipe(Effect.tap(native => Effect.sync(() => rememberBinding(scoped, request.targetThreadId, native))));
      };
      return { ...session, forkThread };
    })),
  };
  owners.set(scoped, { dir, generation });
  return scoped;
}

// Reload can change an instance twice between two registry reads, leaving an
// identical configuration but a different owner for its native bindings.
export function currentBindingOwners(dir: string) {
  const entries = read(dir);
  return (adapter: ProviderAdapter) => owners.get(adapter)?.generation === entries.get(adapter.instanceId)?.generation;
}

export function acceptsBinding(adapter: ProviderAdapter, threadId: string, nativeId: string) {
  const owner = owners.get(adapter);
  if (!owner) return true;
  const entry = read(owner.dir).get(adapter.instanceId);
  return entry?.generation === owner.generation &&
    (!entry || entry.bindings.some(([thread, native]) => thread === threadId && native === nativeId));
}

export function rememberBinding(adapter: ProviderAdapter, threadId: string, nativeId: string) {
  const owner = owners.get(adapter);
  if (!owner) return;
  const entries = read(owner.dir);
  const entry = entries.get(adapter.instanceId);
  if (entry?.generation !== owner.generation) throw Error("Provider instance replaced");
  if (!entry) return;
  entry.bindings = entry.bindings.filter(([thread]) => thread !== threadId);
  entry.bindings.push([threadId, nativeId]);
  write(owner.dir, entries);
}
