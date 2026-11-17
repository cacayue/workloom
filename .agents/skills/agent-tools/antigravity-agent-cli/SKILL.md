---
name: antigravity-agent-cli
description: Run Antigravity CLI (agy) for arbitrary coding, debugging, analysis, planning, review, and interactive tasks. Use whenever the user asks to run agy, asks Antigravity or Gemini to perform a task, requests a second opinion, or wants to start or continue an Antigravity conversation. Forward the requested model, effort, workspace, mode, sandbox, session, and extra agy options.
---

# Antigravity Agent CLI

Run `agy` directly from the requested Git worktree. The default call includes
`--dangerously-skip-permissions`; callers add execution limits through native
`agy` options when needed.

## Choose the shell

In WSL, use the Bash forwarder. It runs `agy` from the requested worktree and
passes every native `agy` option through unchanged.

```bash
bash .agents/skills/agent-tools/antigravity-agent-cli/scripts/run-agy-agent.sh \
  --cwd . \
  --prompt "Implement the focused fix and run its test" \
  --model gemini-3.8-flash-high \
  --effort high \
  --mode accept-edits \
  --sandbox \
  --add-dir ../shared
```

Use `--require-approval` when the human caller wants native permission prompts.
The Bash wrapper omits its default auto-approval argument for that invocation.

For a bare interactive WSL session, call `agy` directly from the worktree and
include the default approval option explicitly:

```bash
cd <worktree>
agy --dangerously-skip-permissions
```

Use the PowerShell wrapper when the caller needs its named prompt, prompt-file,
or session shortcuts.

Use the wrapper for a non-interactive turn:

```powershell
pwsh -NoProfile -File .agents/skills/agent-tools/antigravity-agent-cli/scripts/run-agy-agent.ps1 `
  -Cwd <worktree> `
  -Prompt <task>
```

Use `-Interactive` for a terminal conversation. Use `-ContinueRun` to resume
the most recent conversation in the worktree, or `-Conversation <id>` to
resume a named conversation. Read [references/cli-modes.md](references/cli-modes.md)
when choosing a session or execution option.

## Forward native agy options

Pass `-Model`, `-Effort`, `-Mode`, and `-Sandbox` through named wrapper
parameters. Pass any remaining native `agy` option with `-AgyArgs` as the
final wrapper parameter.

```powershell
pwsh -NoProfile -File .agents/skills/agent-tools/antigravity-agent-cli/scripts/run-agy-agent.ps1 `
  -Cwd . `
  -Prompt "Implement the focused fix and run its test" `
  -Model gemini-3.8-flash-high `
  -Effort high `
  -Mode accept-edits `
  -Sandbox `
  -AgyArgs @("--add-dir", "../shared")
```

Use `-RequireApproval` when the human caller wants native permission prompts.
The wrapper then omits the default auto-approval argument.

Read [references/cli-modes.md](references/cli-modes.md) for the Bash forwarding
contract and the PowerShell shortcuts.

## Route specialized frontend review

Use `$antigravity-frontend-review` when the user needs a read-only Vue/Vben
review with a sanitized evidence bundle and a machine-routable ResultEnvelope.
That skill has a separate execution contract.

## Report

Return the agent output, exit code, active conversation choice, and exact
native `agy` options supplied by the caller. Separate source changes from
verification evidence and final acceptance.
