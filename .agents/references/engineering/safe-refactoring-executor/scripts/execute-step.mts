import { readFileSync } from "node:fs";
import { cli, workspace, local, run, json } from "./common.mts";
import { approved } from "./policy.mts";
const a = cli(["repo", "step-file", "output"]);
let out;
try {
  const repo = local(workspace, a.repo);
  out = local(repo, a.output);
  const step = JSON.parse(readFileSync(local(repo, a["step-file"]), "utf8"));
  const title = step.title ?? "Unnamed step";
  if (!Array.isArray(step.commands))
    throw Error("Step file must contain a commands array.");
  if (!step.commands.length) {
    json(out, {
      title,
      executed: false,
      success: false,
      reason: "No commands defined for this step.",
    });
    process.exitCode = 2;
  } else {
    const executions = [];
    for (const cmd of step.commands) {
      const r = run(approved(cmd, repo), repo);
      executions.push(r);
      if (r.exit_code) break;
    }
    const success = executions.every((r) => !r.exit_code);
    json(out, { title, executed: true, success, executions });
    process.exitCode = success ? 0 : 1;
  }
} catch (e) {
  const reason = e instanceof Error ? e.message : String(e);
  if (out)
    json(out, {
      title: "Unavailable",
      executed: false,
      success: false,
      error_class: "ValueError",
      reason,
    });
  console.error(reason);
  process.exitCode = 1;
}
