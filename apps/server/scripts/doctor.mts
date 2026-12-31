import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { sessionDiagnosticEventSchema } from "@workloom/contracts";
import { runtimePaths } from "../src/shared/runtime-paths.ts";
import { incidents, incidentSummary } from "../src/diagnostics/incidents.ts";
import { readDiagnostics } from "../src/diagnostics/read.ts";
import { doctorOptions, usage } from "./doctor-options.mts";

const report = z.strictObject({
  version: z.literal(1), events: z.array(sessionDiagnosticEventSchema),
  gaps: z.array(z.string().regex(/^[a-z_:]{1,64}$/)),
});

function textReport(data: object): string {
  const lines: string[] = [];
  function render(value: unknown, indent: string) {
    if (Array.isArray(value)) {
      for (const item of value) render(item, indent);
    } else if (value && typeof value === "object") {
      const fields = Object.entries(value);
      lines.push(indent + fields.filter(([, v]) => !v || typeof v !== "object")
        .map(([k,v]) => k + "=" + String(v)).join("  "));
      for (const [k,v] of fields) {
        if (!v || typeof v !== "object") continue;
        if (Array.isArray(v) && v.every(entry => typeof entry === "string")) {
          lines.push(indent + k + ": " + (v.join(", ") || "—"));
        } else {
          lines.push(indent + k + (Array.isArray(v) ? " (" + v.length + ")" : "") + ":");
          render(v, indent + "  ");
        }
      }
    }
  }
  render(data, "");
  return lines.join("\n");
}

function anonymize(data: z.infer<typeof report>) {
  const ids = new Map<string, string>();
  return JSON.stringify(data, (_, value) => {
    if (typeof value !== "string" || !z.uuid().safeParse(value).success) return value;
    if (!ids.has(value)) ids.set(value, randomUUID());
    return ids.get(value);
  });
}

async function main() {
  if (process.argv[2] === "--help") return console.log(usage);
  let opts;
  try {
    opts = doctorOptions(process.argv.slice(2), Date.now());
  } catch {
    process.exitCode = 2;
    return console.error(usage);
  }
  const offline = opts.command === "inspect" && "input" in opts ? opts.input : undefined;
  const { events, gaps } = offline
    ? report.parse(JSON.parse(await readFile(offline, "utf8")))
    : await readDiagnostics(join(runtimePaths().stateDir, "diagnostics"));
  const emit = (data: object, incomplete = false) => {
    if (gaps.length || incomplete) process.exitCode = 4;
    const result = { version: 1, gaps, ...data };
    console.log(opts.json ? JSON.stringify(result) : textReport(result));
  };
  if (opts.command === "status") {
    const sources = ["host", "desktop"].map(source => {
      const records = events.filter(e => e.point.source === source).sort((a,b) => b.utc.localeCompare(a.utc));
      const health = records.find(e => "dropped" in e.point)?.point;
      return { source, latest: records[0]?.utc ?? null, oldest: records.at(-1)?.utc ?? null,
        dropped: health && "dropped" in health ? health.dropped : null, records: records.length };
    });
    return emit({ sources });
  }
  const all = incidents(events);
  if (opts.command === "incidents") {
    const matches = all.filter(e => Date.parse(e.at) >= opts.from && Date.parse(e.at) <= opts.until);
    const start = opts.cursor ? matches.findIndex(e => e.id === opts.cursor) + 1 : 0;
    if (opts.cursor && !start) return emit({ error: "cursor_reset" }, true);
    const page = matches.slice(start, start + opts.limit);
    return emit({ incidents: page.map(incidentSummary),
      nextCursor: matches.length > start + page.length ? page.at(-1)?.id : null }, page.some(i => i.gaps.length > 0));
  }
  const incident = offline ? all[0] : all.find(e => e.id === opts.id);
  if (!incident || (offline && all.length !== 1)) return emit({ error: "incident_unavailable" }, true);
  if (opts.command === "export") {
    await writeFile(opts.output, anonymize({ version: 1, events: incident.timeline, gaps }), { flag: "wx", mode: 0o600 });
    return emit({ exported: true }, incident.gaps.length > 0);
  }
  return emit({ incident }, incident.gaps.length > 0);
}

main().catch((error: NodeJS.ErrnoException) => {
  process.exitCode = error.code === "EACCES" || error.code === "EPERM" ? 3 : 5;
  console.error(error.code === "EEXIST" ? "Output already exists" : "Cannot read or write diagnostic records");
});
