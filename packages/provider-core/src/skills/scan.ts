/** Paths are relative to a trusted root. The host must never follow links. */
export interface SkillSource {
  children(directory: string): AsyncIterable<{ name: string; directory: boolean }>;
  chunks(file: string, limit: number): AsyncIterable<Uint8Array>;
}

type Limits = { entries: number; fileBytes: number; totalBytes: number };
type Filter = { include_only?: string[]; exclude?: string[] };

function segments(path: string) {
  return path.split("/").every(part => part && part !== "." && part !== ".." && !/[\\:\0]/.test(part));
}

function metadata(header: string) {
  const field = (key: string) => {
    const lines = header.split(/\r?\n/);
    const index = lines.findIndex(line => line.startsWith(key + ":"));
    if (index < 0) return "";
    const value = lines[index]!.slice(key.length + 1).trim();
    if (!/^[|>][-+]?$/.test(value)) return value.replace(/^(['"])(.*)\1$/, "$2");
    const body = [];
    for (const line of lines.slice(index + 1)) {
      if (/^\S/.test(line)) break;
      body.push(line.trim());
    }
    return body.join(" ").trim();
  };
  const name = field("name");
  const description = field("description");
  return /^(?!\d)[\p{L}\p{N}_.-]+$/u.test(name) && description ? { name, description } : null;
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

export async function scanSkills(source: SkillSource, strategy: "recursive" | "single-layer",
  limits: Limits = { entries: 4096, fileBytes: 16384, totalBytes: 1048576 }) {
  const skills: { name: string; description: string; path: string }[] = [];
  let entries = 0;
  let bytes = 0;
  const truncated = new Set<keyof Limits>();
  function reserve() {
    if (bytes >= limits.totalBytes) truncated.add("totalBytes");
    if (entries >= limits.entries) truncated.add("entries");
    if (truncated.has("totalBytes") || truncated.has("entries")) return false;
    entries++;
    return true;
  }

  async function read(path: string, manifest = false) {
    const limit = Math.min(limits.fileBytes, limits.totalBytes - bytes);
    const decoder = new TextDecoder();
    let text = "";
    let size = 0;
    for await (const chunk of source.chunks(path, limit)) {
      const part = chunk.subarray(0, limit - size);
      bytes += part.length;
      size += part.length;
      text += decoder.decode(part, { stream: true });
      if (!manifest) {
        if (text.includes("\n") && !/^---\r?\n/.test(text)) return "";
        const end = /\n---\r?\n/.exec(text);
        if (end) return text.slice(0, end.index);
      }
      if (size === limit) {
        truncated.add(bytes === limits.totalBytes ? "totalBytes" : "fileBytes");
        return "";
      }
    }
    text += decoder.decode();
    return manifest || /\n---\r?$/.test(text) ? text : "";
  }

  async function visit(directory: string, depth: number, filter: Filter = {}) {
    for await (const entry of source.children(directory)) {
      if (!reserve()) return;
      if (!segments(entry.name) || entry.name.includes("/")) continue;
      const path = directory ? directory + "/" + entry.name : entry.name;
      if (entry.directory && depth > 0) await visit(path, depth - 1, filter);
      if (entry.directory || entry.name !== "SKILL.md" || !directory) continue;
      const skill = metadata(await read(path));
      if (!skill || filter.exclude?.includes(skill.name) ||
        (filter.include_only && !filter.include_only.includes(skill.name))) continue;
      if (!skills.some(item => item.path === path)) skills.push({ ...skill, path });
    }
  }

  const seen = new Set<string>();
  async function project(path: string) {
    if (!segments(path) || seen.has(path) || !reserve()) return;
    seen.add(path);
    const text = await read(path, true);
    if (!text) return;
    let data: unknown;
    try { data = JSON.parse(text); } catch { return; }
    if (!data || typeof data !== "object") return;
    const manifest = data as Record<string, unknown>;
    for (const parent of strings(manifest.inherits)) await project(parent);
    if (!Array.isArray(manifest.entries)) return;
    for (const item of manifest.entries) {
      if (!reserve()) return;
      const entry = typeof item === "string" ? { path: item } : item;
      if (typeof entry?.path !== "string" || !segments(entry.path)) continue;
      const include = entry.include_only ?? manifest.include_only;
      await visit(entry.path, 1, {
        ...(include !== undefined && { include_only: strings(include) }),
        exclude: [...strings(manifest.exclude), ...strings(entry.exclude)],
      });
    }
  }

  await visit("", strategy === "recursive" ? Infinity : 1);
  if (strategy === "single-layer") await project("skills.json");
  return { skills, entries, bytes, truncated: [...truncated] };
}
