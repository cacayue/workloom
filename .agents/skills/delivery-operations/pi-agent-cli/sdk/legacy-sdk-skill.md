---
name: pi-agent
description: Execute one bounded coding task through the repository-locked Pi SDK runtime in the current worktree, forwarding a task prompt, allowed write paths, optional model, thinking level, and repository Skills, then return a machine-readable ResultEnvelope for the primary agent to verify, continue, ask the user, or stop. Use whenever the user asks Pi to implement, edit, run focused commands, continue a Pi run, or return its execution result.
---

# Pi Implementation Subagent

Use Pi as the delegated implementation executor. The primary agent (Codex/Claude)
keeps user authorization, task splitting, repository verification, continuation
counting, and final adjudication. Pi is a bounded implementation worker: keep
runtime startup, browser work, E2E, database migration, full builds, and final
acceptance in the primary agent.

## Task sizing and evidence classes

- **Small**: one symbol or one test seam, at most 3 files. `-Thinking low`, `300` s.
- **Medium**: one module with its focused tests, at most 6 files. `-Thinking medium`, `600` s. Enables controlled compaction with reserved result budget.
- **Large**: split into multiple runs. 70% of the timeout is the implementation budget; 30% stays for focused verification and the result tool call.

After two targeted searches fail to locate the seam, Pi stops and returns
`BLOCKED` or `PARTIAL_DONE` with a concrete `nextPrompt`.

## Invoke Pi

Run from the target Git worktree root:

```powershell
pwsh -NoProfile -File .agents/skills/delivery-operations/pi-agent-cli/sdk/scripts/run-pi-agent.ps1 `
  -Cwd . `
  -PromptFile <task-prompt.md> `
  -AllowedPath <repo-relative/path-a>,<repo-relative/path-b> `
  -Model <provider/model> `
  -Thinking <level> `
  -Skill <skill-a,skill-b> `
  -TimeoutSec 300 `
  -RunId <stable-run-id>
```

- `-AllowedPath` is required for write-capable tasks; it defines the write boundary and the attempt's change-attribution scope.
- `-Continue` with the same `-RunId` resumes the persisted session as a new attempt. One continuation per run by default.
- Use exactly one of `-Prompt` and `-PromptFile`. Use [references/task-prompt-template.md](references/task-prompt-template.md).

The wrapper resolves `node`, runs the repository-locked `@earendil-works/pi-coding-agent` SDK, loads repository `AGENTS.md` governance context through Pi's native resource loader, reads model credentials through Pi's local stores, and enables only `read`, `grep`, `find`, `ls`, `bash`, `edit`, `write`, plus the task-result tool. Global extensions, skills, prompt templates, and themes stay isolated; the approved vision extension and TaskSpec-named Skills are the only injections.

## Execution-time write boundary

The SDK session receives boundary-enforced base tools (`read`, `bash`, `edit`, `write`) built from Pi's pluggable operations and `spawnHook` interfaces:

- `write`/`edit`/`read` operations resolve every path and reject anything outside the worktree or the allowed roots with `SCOPE_VIOLATION` before touching the filesystem.
- `bash` runs through a `spawnHook` that inspects the command for file targets (explicit commands plus `>`/`>>` redirect targets) and rejects the spawn when a target lands outside the allowed roots.
- Run artifacts (`.local/runs/pi-agent/<runId>/...`) stay writable regardless of allowed roots.

Allowed-path containment is enforced twice: `validateConfig` rejects any configured path outside the worktree before a session starts, and the tool layer rejects violations at execution time. Git Evidence (SHA-256 before/after snapshots, `SCOPE_VIOLATION` post-check) remains the second fail-closed layer for shell commands that bypass static path scanning.

Preflight (credential/model/paths/config) runs before any model session. Auth
failure returns `FAILED_CLOSED / AUTH_REQUIRED / STOP` without starting an
attempt.

## Route the ResultEnvelope

stdout's last line is the machine-readable envelope. Route `nextAction`:

- `VERIFY`: run the repository's authoritative verification in the primary agent; compare with `changed-files.json`, `attempt-delta.json`, and `diff-check.txt`.
- `CONTINUE`: invoke the same `-RunId` with `-Continue` and the returned `nextPrompt` when the original authorization still covers the remaining seam.
- `ASK_USER`: ask only for the missing decision in `nextPrompt`.
- `STOP`: deliver the blocked/failed result with `failureCode` and evidence references.

Failure codes: `AUTH_REQUIRED`, `MODEL_UNAVAILABLE`, `RESULT_MISSING`, `SCOPE_VIOLATION`, `TIMEOUT`, `PROCESS_EXITED`, and `HEADLESS_PERMISSION_REQUIRED` are the common ones. If Pi finishes without submitting a result, one result-only recovery round runs on the same session; a second miss returns `FAILED_CLOSED / RESULT_MISSING / STOP` with a redacted last-assistant artifact.

## Change attribution and scope guard

The wrapper snapshots SHA-256 content digests of every allowed path before and
after each attempt. `COMPLETED` requires either a real observed delta inside the
allowed paths, or `noChangeReason` plus a passing focused verification command.
Any new delta outside the allowed paths (beyond pre-existing dirty files and
`.local/**`) fails closed with `SCOPE_VIOLATION`. Pre-existing dirty files are
preserved; the wrapper never resets, checks out, cleans, commits, or stashes.

Timeouts reclaim the full descendant process tree (graceful first, then hard).

## Run artifacts

```text
.local/runs/pi-agent/<run-id>/
|-- prompt.md, baseline-status.txt
|-- session/<run-id>.jsonl          # sensitive: 0600 on POSIX
|-- attempts/<n>/prompt.md, events.jsonl, stderr.log, result.json
|-- attempts/<n>/allowed-paths-before.json, allowed-paths-after.json, attempt-delta.json
|-- status-after.txt, changed-files.json, diff-check.txt
`-- result.json                     # primary agent's read entry
```

Lifecycle events: `TASK_ACCEPTED → PREFLIGHTING → READY → RUNNING → RESULT_RECEIVED → VERIFY_PENDING/CLOSED`; failures carry `failureCode`. Logs and results are redacted; session files stay user-private on POSIX.

## Outer verification boundary

The primary agent owns full builds, runtime health, E2E, migrations, GitNexus
checks, documentation, and final acceptance. Pi may run only the focused checks
named in its prompt, and every reported command must carry its observed exit
code. Treat `COMPLETED / VERIFY` as a handoff, never as repository acceptance.

## Direct smoke check

Use a temporary Git worktree and one harmless file creation task; require exit
code `0`, `COMPLETED/VERIFY`, a real `changedFiles` entry, a session JSONL, and
an identical run-level `result.json`. See [evals/evals.json](evals/evals.json)
for trigger and lifecycle scenarios.

The bundled result contract comes from revision `796c338e1` of the original SDK companion tools. It stays alongside the runtime so the skill does not depend on a sibling checkout.
