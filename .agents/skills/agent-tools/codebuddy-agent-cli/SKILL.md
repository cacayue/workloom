---
name: codebuddy-agent-cli
description: Run the CodeBuddy CLI (codebuddy, cbc) headless for coding, debugging, analysis, evidence collection, review, and parallel delegation, or interactively for terminal sessions. Use whenever the user asks CodeBuddy to perform, continue, review, or parallelize work, wants a second opinion from CodeBuddy, wants another agent to delegate a task to a local CodeBuddy session, or needs CodeBuddy's native model, effort, tool, session, sandbox, or project options. Delegation defaults are ollama/deepseek-v4.1-flash:1017 with --effort max.
---

# CodeBuddy Agent CLI

Run `codebuddy` from the requested Git worktree. The Bash forwarder performs a
read-only preflight, isolates nested runs from the parent session's ports and
trace variables, and supplies delegation defaults. Callers choose tools,
sessions, model, effort, sandbox, and execution limits through native
`codebuddy` options.

## WSL quick start

```bash
bash .agents/skills/agent-tools/codebuddy-agent-cli/scripts/run-codebuddy-agent-cli.sh \
  --cwd . \
  --role worker \
  --prompt "Implement the focused fix and run its test" \
  -- --output-format json --max-turns 40
```

Before launching CodeBuddy, the wrapper performs a read-only preflight: `--cwd`
must resolve to the Git worktree root, the executable must pass a bounded
version check, and requested model, effort, tool, session, and port values must
be valid. The preflight does not start a model turn or create a session. It
prints a sanitized `CBC_*` receipt; the prompt and raw native argument list
never appear in it. Read
[`references/cli-contract.md`](references/cli-contract.md) for the full option,
receipt, and forwarding contract, and run
`scripts/run-codebuddy-agent-cli.test.sh` after changing the wrapper.

## Defaults

The wrapper supplies these only when the caller omits the matching native
option; caller-provided options always win:

| Default | Value | Why |
| --- | --- | --- |
| Model | `--model ollama/deepseek-v4.1-flash:1017` | Project delegation mandate. |
| Reasoning | `--effort max` | Maximum reasoning effort. |
| Port | `--port 0` | Parent CodeBuddy sessions hold a stable Web UI port; nested headless runs must bind an auto-assigned port or fail with EADDRINUSE. |
| Permissions | `-y` | Injected only when the caller passes no `-y`, no `--permission-mode`, and no `--require-approval`; unattended headless tool use otherwise relies on approval rules that cannot prompt. |

Use `--require-approval` to drop the default `-y` for read-only work. Native
`--tools` restricts which built-in tools exist (`--tools "Read,Grep,Glob"` for
a hard read-only run, `--tools ""` to disable all built-ins). Native
`--allowedTools` / `--disallowedTools` are approval rules, not a capability
boundary: they pre-approve or block specific calls while inherited settings
(`permissions.allow`) and MCP servers keep their own reach. Conflicting
`--require-approval` + `-y`/`--permission-mode bypassPermissions` combinations
are rejected in preflight. HIGH/CRITICAL-risk commands still ask and are denied
in headless mode; that guardrail is deliberate.

## Roles

Use `--role collector`, `--role context-manager`, `--role investigator`, or
`--role worker` to append a project-local work contract to CodeBuddy's system
prompt. Use `--role-file <path>` for another role already stored in the target
project, written as Markdown, text, or Codex TOML. Relative paths resolve from
`--cwd`; TOML roles must contain a string `developer_instructions` field.

Roles define work method and output shape. For Markdown/text roles the full
text is appended. For Codex TOML roles, only `developer_instructions` is
consumed; `model`, `model_reasoning_effort`, `sandbox_mode`, and MCP-related
metadata remain descriptive. Native CodeBuddy options remain the source of
truth for models, tools, sessions, sandbox, and permissions. Select tools
explicitly for each task; evidence collection commonly uses
`--require-approval --tools "Read,Grep,Glob"`.

Read [`references/roles.md`](references/roles.md) when selecting a built-in
role or defining a project role.

## Model selection

The mandate default is `ollama/deepseek-v4.1-flash:1017` with `--effort max`. There is no
multi-profile routing table; read
[`references/model-profiles.md`](references/model-profiles.md) when a task
needs a model or effort override, or when judging how lower-effort runs trade
depth for latency.

## Delegation patterns

- Read-only collection:
  `--require-approval --tools "Read,Grep,Glob" --role collector`.
- Implementation: defaults are write-capable; bound the run with
  `--max-turns <n>` and state the acceptance criteria in the prompt.
- Structured handoff: `--output-format json` so the parent reads the `result`
  element's `result` field directly; add `--json-schema` when a validated shape
  is needed.
- Parallel fan-out: separate wrapper calls with distinct `--session-id`
  values; each run keeps its own receipt and transcript.
- Session continuation: forward native `--resume <id>` or `--continue`
  unchanged for a follow-up turn in the same conversation.

## Report

Return CodeBuddy's raw output, the wrapper's sanitized `CBC_*` receipt lines,
and the exit code. The receipt carries `CBC_MODEL_SOURCE`,
`CBC_REQUESTED_MODEL`, `CBC_REQUESTED_EFFORT`, `CBC_REQUESTED_TOOLS`,
`CBC_REQUESTED_SESSION`, `CBC_REQUESTED_PORT`, `CBC_PERMISSION_PROFILE`,
`CBC_ENV_ISOLATION`, `CBC_ROLE`, `CBC_ROLE_SOURCE`, and `CBC_PROMPT: omitted`;
the exit code arrives after the run as `CBC_EXIT_CODE`. Treat raw CLI output as
human-readable evidence, and persist long findings at the artifact path
supplied in the task prompt.

With `--output-format json`, the payload is the message array printed after the
receipt; locate it by the first line starting with `[` and read the element
whose `type` is `result` (`result.result` holds the answer, and
`result.permission_denials` / `result.num_turns` describe the run). Run
`scripts/extract-codebuddy-result.py <raw-output-file>` to get those fields
directly; see [`references/cli-contract.md`](references/cli-contract.md) for
the parsing recipe.
