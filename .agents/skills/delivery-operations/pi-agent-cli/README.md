---
name: pi-agent-cli
description: Run native Pi CLI with optional bounded roles for coding, debugging, analysis, evidence collection, review, and interactive tasks. Use when the user asks Pi to perform or continue work, adopt a named or file-based role, or use native Pi model, tool, session, skill, extension, and project options.
---

# Pi Agent CLI

Run `pi` directly from the requested Git worktree. The Bash forwarder adds
Pi's native `--approve` option by default. Callers choose all tool, session,
extension, model, and execution limits through native Pi options.

## WSL quick start

```bash
bash .agents/skills/delivery-operations/pi-agent-cli/scripts/run-pi-agent-cli.sh \
  --cwd . \
  --role worker \
  --prompt "Implement the focused fix and run its test" \
  -- --session-id focused-fix-001 \
     --session-dir .local/runs/pi-agent-cli/focused-fix-001/session
```

Before launching Pi, the wrapper performs a read-only preflight: `--cwd` must
resolve to the Git worktree root, the executable must pass a bounded version
check, and requested model, thinking/effort, tools, and session values must be
valid. The wrapper avoids Pi help probing because Pi 0.85.1 initializes local
credential/model-cache files before printing help.
The preflight does not start a model turn or create a session. It prints a
minimal receipt with requested values and `PI_PROVIDER_RECEIPT: unavailable`;
provider-actual values require a real provider receipt. The preflight seam is
`scripts/pi-agent-cli-preflight.sh`; focused coverage is in
`scripts/run-pi-agent-cli.test.sh`.

## Roles

Use `--role collector`, `--role context-manager`, `--role investigator`, or
`--role worker` to append a project-local work contract to Pi's system prompt.
Use `--role-file <path>` for another role already stored in the target project,
written as Markdown, text, or Codex TOML. Relative paths resolve from `--cwd`;
TOML roles must contain a string `developer_instructions` field.

Roles define work method and output shape. For Markdown/text roles the full
text is appended. For Codex TOML roles, only `developer_instructions` is
consumed; `model`, `model_reasoning_effort`, `sandbox_mode`, and MCP-related
metadata remain descriptive. Native Pi options remain the source of truth for
models, tools, sessions, extensions, and approval. Select tools explicitly for
each task; evidence collection commonly uses
`--tools read,grep,find,ls --no-extensions --no-skills`.

Read [`references/roles.md`](references/roles.md) when selecting a built-in
role, loading a curated Codex agent template, or defining a project role.

## Semantic model routing

Select the profile and check its prerequisites in [Model profiles](references/model-profiles.md).

## Model selection

Pass the selected profile's `--model <provider/model>` and `--thinking <level>`
as explicit native Pi arguments. Caller-supplied native model and thinking
options take precedence over a semantic recommendation. The wrapper supplies
`ollama/deepseek-v4.1-flash:1017` when `--model` is absent and supplies `max` when
`--thinking` is absent.

Pass all remaining Pi options unchanged. Use `--` when a native option name
overlaps with a wrapper option.

```bash
bash .agents/skills/delivery-operations/pi-agent-cli/scripts/run-pi-agent-cli.sh \
  --cwd . \
  --prompt "Locate every caller of the changed DTO and report the evidence" \
  -- --model openai-codex/gpt-6-luna --thinking xhigh \
     --tools read,grep,find,ls --no-extensions --no-skills
```

Use `--interactive` to start a terminal conversation. Use `--require-approval`
when the caller wants Pi to decide whether to trust project-local files.

Pi runs with the operating-system privileges of its launcher. Native
`--tools`, `--exclude-tools`, `--no-tools`, `--session-id`, `--session-dir`,
`--continue`, `--resume`, `--skill`, and `--extension` options supply the
caller-selected task shape and limits.

## Report

Return Pi's raw output, the wrapper's sanitized `PI_*` receipt lines, and exit
code. The receipt includes `PI_REQUESTED_MODEL`, `PI_REQUESTED_THINKING`,
`PI_REQUESTED_EFFORT`, `PI_REQUESTED_TOOLS`, `PI_REQUESTED_SESSION`, role-field
handling, and `PI_PROMPT: omitted`; it excludes the prompt and raw native
argument list. Treat raw CLI output as human-readable evidence. `PI_ROLE` and
`PI_ROLE_SOURCE` identify the effective role; runtime options remain the
authority boundary.
