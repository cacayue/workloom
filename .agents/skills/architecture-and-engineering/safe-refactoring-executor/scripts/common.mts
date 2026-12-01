import * as fs from "node:fs";
import * as path from "node:path";
import { spawnSync } from "node:child_process";
import { parseArgs } from "node:util";
export function cli(
  required: string[],
  optional: string[] = [],
): Record<string, string> {
  const options: Record<
    string,
    { type: "string" | "boolean"; short?: string }
  > = { help: { type: "boolean", short: "h" } };
  for (const k of [...required, ...optional])
    options[k] = { type: k === "execute" ? "boolean" : "string" };
  const { values } = parseArgs({ options });
  if (values.help) {
    console.log(
      "Usage:",
      path.basename(process.argv[1]),
      ...required.map((k) => "--" + k + " VALUE"),
      ...optional.map(
        (k) => "[--" + k + (k === "execute" ? "" : " VALUE") + "]",
      ),
    );
    process.exit(0);
  }
  for (const k of required)
    if (typeof values[k] !== "string") throw Error("Missing --" + k);
  return Object.fromEntries(
    Object.entries(values).map(([k, v]) => [k, String(v)]),
  );
}
export function local(base: string, input: string) {
  let current = path.isAbsolute(input) ? path.parse(input).root : base;
  for (const part of input.split(
    process.platform === "win32" ? /[\\/]/ : path.sep,
  )) {
    current = path.join(current, part);
    if (fs.lstatSync(current, { throwIfNoEntry: false })?.isSymbolicLink())
      current = fs.realpathSync(current);
  }
  const rel = path.relative(base, current);
  if (rel === ".." || rel.startsWith(".." + path.sep) || path.isAbsolute(rel))
    throw Error("Path must stay inside " + base + ": " + input);
  return current;
}
export const workspace = path.resolve(import.meta.dirname, "../../../..");
export function write(p: string, s: string) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, s);
}
export function json(p: string, v: unknown) {
  write(p, JSON.stringify(v, null, 2));
}
export function run(argv: string[], cwd: string) {
  const r = spawnSync(argv[0], argv.slice(1), {
    cwd,
    encoding: "utf8",
    maxBuffer: Infinity,
  });
  if (r.error) throw r.error;
  return {
    argv,
    command: argv.join(" "),
    exit_code: r.status ?? 1,
    stdout: r.stdout,
    stderr: r.stderr,
  };
}
