type Environment = Readonly<Record<string, string | undefined>>;

export function buildProcessEnvironment(base: Environment, instance: Environment = {}, policy: {
  stripKeys?: readonly string[]; inject?: Environment;
} = {}) {
  const blocked = new Set(policy.stripKeys?.map(key => key.toUpperCase()));
  const entries = new Map<string, [string, string]>();
  const mount = Object.entries(base).find(([key, value]) => value !== undefined && key.toUpperCase() === "APPDIR")?.[1];
  for (const layer of [base, instance, policy.inject ?? {}]) {
    for (const [name, value] of Object.entries(layer)) {
      const key = name.toUpperCase();
      if (value === undefined || blocked.has(key)) continue;
      if (layer === base && mount) {
        if (["APPDIR", "APPIMAGE", "ARGV0", "OWD"].includes(key)) continue;
        if (["PATH", "LD_LIBRARY_PATH", "XDG_DATA_DIRS", "QT_PLUGIN_PATH"].includes(key)) {
          entries.set(key, [name, value.split(":").filter(p => p !== mount && !p.startsWith(mount + "/")).join(":")]);
          continue;
        }
      }
      entries.set(key, [name, value]);
    }
  }
  return Object.fromEntries(entries.values());
}

export function parseLaunchArgs(raw: string): readonly string[] {
  const result: string[] = [];
  let word = "", quote = "", started = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]!;
    if (ch === "\\" && quote !== "'") {
      const next = raw[i + 1];
      if (next === undefined) throw new SyntaxError("Incomplete escape in launchArgs");
      if (next === quote || (quote === '"' && next === "\\") || (!quote && /[\s'"\\]/.test(next))) { word += next; i++; }
      else word += ch;
    } else if (quote) {
      if (ch === quote) quote = ""; else word += ch;
    } else if (ch === "'" || ch === '"') quote = ch;
    else if (/\s/.test(ch)) {
      if (started) result.push(word);
      started = false; word = ""; continue;
    } else word += ch;
    started = true;
  }
  if (quote) throw new SyntaxError("Unclosed quote in launchArgs");
  if (started) result.push(word);
  return result;
}
