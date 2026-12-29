import { dirname, join } from "node:path";
import { readFileSync, mkdirSync, existsSync } from "node:fs";
import { cli, workspace, local, run, write, json } from "./common.mts";
const a = cli(
  ["repo", "test-command", "output-report"],
  ["goal", "plan", "state-dir", "execute"],
);
const repo = local(workspace, a.repo),
  report = local(repo, a["output-report"]),
  state = local(
    repo,
    a["state-dir"] ?? join(dirname(report), "safe-refactor-state"),
  );
const planPath = local(repo, a.plan ?? join(state, "plan.json"));
if (!a.goal && !a.plan) throw Error("Provide either --goal or --plan.");
mkdirSync(state, { recursive: true });
function child(name: string, ...args: string[]) {
  return run(
    [process.execPath, join(import.meta.dirname, name + ".mts"), ...args],
    repo,
  );
}
if (a.goal) {
  const r = child(
    "parse-refactoring-goal",
    "--goal",
    a.goal,
    "--output",
    planPath,
  );
  if (r.exit_code) throw Error(r.stderr || r.stdout);
}
const read = (p: string) => JSON.parse(readFileSync(p, "utf8"));
const plan = read(planPath);
function verify(prefix: string) {
  const out = local(repo, join(state, prefix + "-test.json"));
  const r = child(
    "run-tests",
    "--repo",
    repo,
    "--command",
    a["test-command"],
    "--output-json",
    out,
    "--output-log",
    join(state, prefix + "-test.log"),
  );
  return { code: r.exit_code, passed: existsSync(out) && read(out).passed };
}
const baseline = verify("baseline");
const bool = (v: unknown) => (v == null ? "None" : v ? "True" : "False");
const lines = [
  `# Safe Refactor Report: ${plan.goal ?? "Unnamed goal"}`,
  "",
  `- Pattern: \`${plan.pattern ?? "unknown"}\``,
  `- Confidence: \`${plan.confidence ?? "unknown"}\``,
  `- Execute mode: \`${bool(!!a.execute)}\``,
  `- Baseline passed: \`${bool(baseline.passed)}\``,
  "",
  "## Steps",
];
if (baseline.code) process.exitCode = baseline.code;
else
  for (const step of plan.steps ?? []) {
    let success: null | boolean = null,
      passed: null | boolean = null,
      notes =
        "Plan-only mode. Populate step commands and rerun with --execute when ready.";
    if (a.execute) {
      const prefix = "step-" + step.id;
      const file = local(repo, join(state, prefix + ".json")),
        out = local(repo, join(state, prefix + "-execution.json"));
      json(file, step);
      const r = child(
        "execute-step",
        "--repo",
        repo,
        "--step-file",
        file,
        "--output",
        out,
      );
      success = existsSync(out) && read(out).success;
      if (r.exit_code) {
        passed = false;
        notes =
          "Execution failed or was refused before verification. Review the execution artifact.";
      } else {
        const v = verify(prefix);
        passed = v.passed;
        notes = v.code
          ? "Verification failed. Stop here and restore the last known good state manually."
          : "Execution and verification both passed.";
      }
    }
    lines.push(
      `### Step ${step.id}: ${step.title ?? "Untitled step"}`,
      `- Planned only: \`${bool(!a.execute)}\``,
      `- Execution success: \`${bool(success)}\``,
      `- Verification passed: \`${bool(passed)}\``,
      `- Notes: ${notes}`,
      "",
    );
    if (passed === false) {
      lines.push(
        "## Manual attention required",
        "- A step failed verification. Review the per-step JSON artifacts and restore the last known good state manually before continuing.",
        "",
      );
      break;
    }
  }
write(report, lines.join("\n"));
