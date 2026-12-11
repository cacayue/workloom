import { cli, workspace, local, run, write, json } from "./common.mts";
import { approved } from "./policy.mts";
const a = cli(["repo", "command", "output-json", "output-log"]);
let out, log, repo;
try {
  repo = local(workspace, a.repo);
  out = local(repo, a["output-json"]);
  log = local(repo, a["output-log"]);
  const argv = approved(a.command, repo);
  const start = Date.now();
  const r = run(argv, repo);
  write(log, [r.stdout, r.stderr].filter(Boolean).join("\n"));
  json(out, {
    command: a.command,
    argv,
    repo,
    exit_code: r.exit_code,
    passed: r.exit_code === 0,
    duration_seconds: (Date.now() - start) / 1000,
    log_path: log,
  });
  process.exitCode = r.exit_code;
} catch (e) {
  const reason = e instanceof Error ? e.message : String(e);
  if (log) write(log, reason);
  if (out)
    json(out, {
      command: a.command,
      repo,
      passed: false,
      error_class: "ValueError",
      reason,
      log_path: log ?? null,
    });
  console.error(reason);
  process.exitCode = 1;
}
