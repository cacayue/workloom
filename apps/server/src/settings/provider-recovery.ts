import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { DiskSettings, ProviderInstanceConfig } from "@workloom/contracts";
import { isDeepStrictEqual } from "node:util";
import { replaceBindings } from "../shared/native-bindings.ts";

const checkpoint = z.object({
  salt: z.uuid(),
  identities: z.record(z.string(), z.string().length(128)),
});

// Compare launch identities across a restart without copying config or env into state.
// Object key order is immaterial; array order (notably launch arguments) is not.
function identity(salt: string, { driver, config, environment }: ProviderInstanceConfig) {
  const canonical = JSON.stringify([driver, config ?? {}, environment ?? []], (_, value) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]])) : value);
  return createHash("sha512").update(salt).update(canonical).digest("hex");
}

export async function providerRecovery(dir: string, initial: DiskSettings | undefined) {
  const path = join(dir, "provider-identities.json");
  const raw = await readFile(path, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return undefined;
  });
  let last = raw === undefined ? undefined : checkpoint.parse(JSON.parse(raw));
  const salt = last?.salt ?? randomUUID();
  const describe = (settings: DiskSettings) => Object.fromEntries(
    Object.entries(settings.providerInstances).map(([id, config]) => [id, identity(salt, config)]),
  );

  // A first valid startup adopts legacy bindings. A first corrupt startup has
  // no trustworthy owner; never infer that the registered defaults owned them.
  const legacy = initial && describe(initial);
  return async function reconcile(settings: DiskSettings, defaults: readonly string[], publish?: () => void) {
    const before = last?.identities ?? legacy;
    const identities = describe(settings);
    if (last && isDeepStrictEqual(last.identities, identities)) return publish?.();

    let replaced: string[];
    if (!before) {
      replaced = [...new Set([...defaults, ...Object.keys(identities)])];
    } else if (!Object.keys(before).length && Object.keys(identities).length) {
      replaced = defaults.filter(id => identities[id] !== identity(salt, { driver: id }));
    } else {
      replaced = Object.keys(before).filter(id => before[id] !== identities[id]);
    }

    await mkdir(dir, { recursive: true, mode: 0o700 });
    const temp = path + "." + randomUUID();
    try {
      await writeFile(temp, JSON.stringify({ salt, identities }), { flag: "wx", mode: 0o600 });
      // A crash after settings publication leaves the old checkpoint, so the
      // next startup repeats invalidation before allowing any provider access.
      replaceBindings(dir, replaced, publish);
      await rename(temp, path);
      last = { salt, identities };
    } finally { await rm(temp, { force: true }); }
  };
}
