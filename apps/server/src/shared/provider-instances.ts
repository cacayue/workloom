import type { ProviderDriverInfo, ProviderInstanceConfig } from "@workloom/contracts";

type Entries = ReadonlyArray<readonly [string, ProviderInstanceConfig]>;

export function defaultProviderInstances(drivers: readonly ProviderDriverInfo[]): Entries {
  return drivers.map(info => [info.driverKind, {
    driver: info.driverKind, displayName: info.displayName, enabled: info.hasDefaultInstance,
  }]);
}

// Only an empty configuration selects defaults. Disabled rows added for discovery
// are not replacements for an explicitly removed instance.
export function effectiveInstances<T>(configured: Record<string, T>, defaults: Record<string, T>) {
  return Object.keys(configured).length ? configured : defaults;
}

export function registryEntries(configured: Record<string, ProviderInstanceConfig>, defaults: Entries): Entries {
  const entries = Object.entries(effectiveInstances(configured, Object.fromEntries(defaults)));
  const drivers = new Set(entries.map(([, config]) => config.driver));
  const ids = new Set(entries.map(([id]) => id));
  for (const [base, config] of defaults) {
    if (drivers.has(config.driver)) continue;
    let id = base;
    for (let suffix = 2; ids.has(id); suffix++) id = base + "-" + suffix;
    ids.add(id);
    entries.push([id, { ...config, enabled: false }]);
  }
  return entries;
}
