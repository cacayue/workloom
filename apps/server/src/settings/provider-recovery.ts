import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { DiskSettings, ProviderDriverInfo, ProviderInstanceConfig } from "@workloom/contracts";
import { isDeepStrictEqual } from "node:util";
import { defaultProviderInstances, effectiveInstances } from "../shared/provider-instances.ts";
import { stageBindingReplacement } from "../shared/native-bindings.ts";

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
  const enabledDefaults = (drivers: readonly ProviderDriverInfo[]) =>
    defaultProviderInstances(drivers).filter(([, config]) => config.enabled);
  const defaultIdentities = (drivers: readonly ProviderDriverInfo[]) =>
    Object.fromEntries(enabledDefaults(drivers).map(([id, config]) => [id, identity(salt, config)]));

  function migrationDrivers(drivers: readonly ProviderDriverInfo[]): ReadonlyMap<string, string> {
    if (!initial || !legacy) return new Map();
    const configs = effectiveInstances(initial.providerInstances, Object.fromEntries(enabledDefaults(drivers)));
    const defaults = defaultIdentities(drivers);
    const before = effectiveInstances(last?.identities ?? legacy, defaults);
    const current = effectiveInstances(legacy, defaults);
    return new Map(Object.entries(configs).flatMap(([id, config]) =>
      before[id] === current[id] ? [[id, config.driver] as const] : []));
  }

  async function reconcile(settings: DiskSettings, drivers: readonly ProviderDriverInfo[], publish?: () => void) {
    const before = last?.identities ?? legacy;
    const identities = describe(settings);
    if (last && isDeepStrictEqual(last.identities, identities)) return publish?.();

    // Checkpoints keep the original explicit map. Expand both sides identically,
    // including empty maps written by older Hosts, without promoting disabled slots.
    const defaults = defaultIdentities(drivers);
    const next = effectiveInstances(identities, defaults);
    const previous = before && effectiveInstances(before, defaults);
    const replaced = previous
      ? Object.keys(previous).filter(id => previous[id] !== next[id])
      : [...new Set([...drivers.map(driver => driver.driverKind), ...Object.keys(next)])];

    await mkdir(dir, { recursive: true, mode: 0o700 });
    const temp = path + "." + randomUUID();
    try {
      await writeFile(temp, JSON.stringify({ salt, identities }), { flag: "wx", mode: 0o600 });
      // Invalidate before either rename. Settings are the commit point: a failed
      // checkpoint must never leave a newer settings file than the live snapshot.
      const rollback = stageBindingReplacement(dir, replaced);
      try {
        await rename(temp, path);
        try { publish?.(); }
        catch (error) {
          if (last) {
            await writeFile(temp, JSON.stringify(last), { flag: "wx", mode: 0o600 });
            await rename(temp, path);
          } else await rm(path, { force: true });
          throw error;
        }
      } catch (error) {
        rollback?.();
        throw error;
      }
      last = { salt, identities };
    } finally { await rm(temp, { force: true }); }
  };
  return { reconcile, migrationDrivers };
}
