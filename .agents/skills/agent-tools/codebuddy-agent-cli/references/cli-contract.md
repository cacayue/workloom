# CodeBuddy Agent CLI Wrapper Contract

The wrapper (`scripts/run-codebuddy-agent-cli.sh`) is a thin, auditable seam
between a caller agent and the native `codebuddy` CLI. It validates the request
before any model turn, supplies delegation defaults, isolates nested runs, and
prints a sanitized receipt.

## Wrapper options

| Option | Meaning |
| --- | --- |
| `--cwd <path>` | Required. Must resolve to the Git worktree root the caller targets. |
| `--prompt <text>` | One non-interactive (headless) turn. |
| `--interactive` | Native interactive session instead of `--prompt`. |
| `--role <name>` | Append a built-in role from `roles/`. |
| `--role-file <path>` | Append a Markdown, text, or Codex TOML role. Relative paths resolve from `--cwd`. |
| `--require-approval` | Omit the wrapper's default `-y`. Rejected in preflight when combined with `-y`/`--dangerously-skip-permissions` or `--permission-mode bypassPermissions`. |
| `--codebuddy-command <path>` | Alternate executable for tests or custom installs. |
| `--help` | Usage. |
| `--` | Begins native arguments. Wrapper-only option tokens after it fail with `INVALID_CONFIG`; other arguments, including native `--help`, are forwarded verbatim. |

Place `--require-approval`, `--cwd`, `--prompt`, `--role`, `--role-file`,
`--interactive` and `--codebuddy-command` before `--`. These reserved tokens
(including `--name=value` forms) are rejected after the delimiter to prevent
silent loss of wrapper policy. `--no-preflight` is also rejected there.
Unknown wrapper arguments are forwarded to `codebuddy` unchanged. `--cwd` is
mandatory so the wrapper never guesses a repository, and a request must carry
either `--prompt` or `--interactive` so an agent call cannot silently start a
waiting TUI.

## Defaults and precedence

The wrapper adds these only when the caller omits the matching native option:

| Option | Default | Reason |
| --- | --- | --- |
| `--model` | `ollama/deepseek-v4.1-flash:1017` | Project delegation mandate. |
| `--effort` | `max` | Maximum reasoning effort for delegated work. |
| `--port` | `0` | Auto-assigned port. Parent CodeBuddy sessions hold a stable Web UI port (recorded in `~/.codebuddy/web-ui-port.json`); a nested headless run that reuses it fails with `EADDRINUSE`. |
| `-y` | injected only when the caller passes no `-y`, no `--permission-mode`, and no `--require-approval` | Unattended headless tool use must be pre-authorized; otherwise Bash/Write-class calls are denied because no prompt can be answered. |

Precedence: caller native options > wrapper defaults. `CBC_PERMISSION_PROFILE`
describes the effective posture from the actual arguments, so it always agrees
with what `codebuddy` receives; contradictory requests (for example
`--require-approval` with a native `-y`) fail preflight instead of being
silently resolved. `-y` still lets HIGH/CRITICAL-danger commands ask; headless
runs deny those instead of hanging, which is a guardrail rather than a bug.

## Tool access semantics

Native CodeBuddy separates capability from approval:

- `--tools <value>` restricts which built-in tools exist for the session:
  `--tools "Read,Grep,Glob"` is the hard read-only pattern, `--tools ""`
  disables all built-ins, and `--tools default` restores them.
- `--allowedTools` / `--disallowedTools` are approval rules. They pre-approve
  or block specific tool calls; they do not remove other built-ins from the
  session, and inherited `permissions.allow` settings and MCP servers keep
  their own reach.
- `--require-approval` only stops the wrapper from injecting `-y`. Pair it
  with `--tools` when a run must not be able to write, and inspect
  `permission_denials` in JSON output for denied calls.

`CBC_REQUESTED_TOOLS` records the requested posture (`restrict:*`, `include:*`,
`exclude:*`, or `*:none` for empty values). Like `CBC_REQUESTED_MODEL`, it
records the request rather than proving that inherited configuration is
equally narrow; probe with a denied-tool request when that distinction
matters.

## Environment isolation

A nested run inherits the parent session's trace variables
(`CODEBUDDY_SESSION_ID`, `CODEBUDDY_PROJECT_DIR`, `CODEBUDDY_ARTIFACTS`,
conversation and request IDs, `BAGGAGE`). The wrapper clears them so the
delegated run is an independent session whose project state and artifacts
belong to `--cwd`, not to the parent conversation. `CBC_ENV_ISOLATION` records
that this happened.

## Receipt

The preflight prints one `CBC_*` block before CodeBuddy starts; the prompt and
raw native argument list never appear in it.

| Line | Meaning |
| --- | --- |
| `CBC_PREFLIGHT_RECEIPT_VERSION` / `CBC_PREFLIGHT_STATUS` | Receipt schema and `READY`/`FAILED` result. |
| `CBC_CWD` / `CBC_GIT_ROOT` | Verified target worktree identity. |
| `CBC_PATH` / `CBC_VERSION` | Executable path and sanitized version probe. |
| `CBC_MODEL_SOURCE` / `CBC_REQUESTED_MODEL` | `default-deepseek-v4.1-flash` or `caller-selected`, with the effective model. |
| `CBC_REQUESTED_EFFORT` | Effective reasoning effort. |
| `CBC_REQUESTED_TOOLS` | `unspecified`, `include:*`, `exclude:*`, or `restrict:*` (`*:none` when the value is empty). |
| `CBC_REQUESTED_MODE` | `headless` or `interactive`. |
| `CBC_REQUESTED_SESSION` | `mode=default|explicit|resume|continue|fork|ephemeral,id=...`. |
| `CBC_REQUESTED_PORT` | `auto-0` or the caller's port. |
| `CBC_PERMISSION_PROFILE` | `skip-permissions` (wrapper-injected `-y`), `skip-permissions-explicit` (caller `-y`), `permission-mode:<mode>`, or `require-approval`. |
| `CBC_SANDBOX` | `none` or `requested` (native `--sandbox`). |
| `CBC_ROLE` / `CBC_ROLE_SOURCE` | Effective role and its file path. |
| `CBC_PROMPT` | Always `omitted`. |
| `CBC_EXIT_CODE` | CodeBuddy's exit code, printed after the run; the wrapper exits with the same code. |

Failures print `CBC_PREFLIGHT_STATUS: FAILED` and
`CBC_PREFLIGHT_FAILURE_CODE` to stderr and exit `2` without starting a model
turn.

## Output formats

`--output-format text` (default) prints only the final answer.
`--output-format json` prints a pretty-printed array of message objects after
the receipt: `user` (the input), `file-history-snapshot`, `reasoning`,
`function_call` and `function_call_result` (tool calls and their output),
`assistant`, and a final `result` element.

For agent consumers:

- Locate the payload by the first line beginning with `[`. Do not search for
  the first `[` character: receipt lines can contain `[REDACTED]`. The
  trailing `CBC_EXIT_CODE:` line is outside the payload, so parse with a
  decoder that stops at the array end instead of `json.loads()` over the whole
  output.
- Read the element whose `type` is `result`: `result.result` is the final
  answer text, and `is_error`, `num_turns`, `permission_denials`,
  `total_cost_usd`, `usage`, and `session_id` describe the run. Check
  `permission_denials` when a delegated run looks like it silently skipped
  work.

`scripts/extract-codebuddy-result.py <raw-output-file>` performs this
extraction and prints those fields as JSON:

```bash
bash .agents/skills/agent-tools/codebuddy-agent-cli/scripts/run-codebuddy-agent-cli.sh \
  --cwd . --prompt "..." -- --output-format json > /tmp/run.out
python3 .agents/skills/agent-tools/codebuddy-agent-cli/scripts/extract-codebuddy-result.py /tmp/run.out
```

The `assistant` message and `function_call` / `function_call_result` elements
remain available in the array for reviewing the full turn, including tool
calls and their output.

Add `--json-schema` when the task needs a validated shape, and
`--output-format stream-json` for real-time events on long runs.

## Sessions

Native `--session-id`, `--resume <id>`, `--continue`, `--fork-session`, and
`--no-session-persistence` are forwarded unchanged and echoed in
`CBC_REQUESTED_SESSION`. Give parallel delegated runs distinct `--session-id`
values so their transcripts stay separable. Bare `--resume` (interactive
selection) is rejected in headless mode.

## Delegation patterns

- Read-only collection:
  `--require-approval --tools "Read,Grep,Glob" --role collector`.
- Implementation: defaults are write-capable; bound the run with
  `--max-turns <n>` and keep the caller's acceptance criteria in the prompt.
- Structured handoff: `--output-format json` (optionally `--json-schema`) so
  the parent agent can parse the assistant message directly.
- Parallel fan-out: several wrapper calls with distinct `--session-id` and
  `--cwd`; each receipt stays independent.
- Untrusted or risky tasks: prefer native `--sandbox` and keep `--tools`
  narrow; use `--allowedTools` only to pre-approve specific calls, since it
  widens approval rather than restricting capability.

## Verification

`scripts/run-codebuddy-agent-cli.test.sh` covers the receipt, default
injection, caller override, role loading, TOML role extraction, and
fail-closed preflight cases against a fake executable. Run it after changing
the wrapper, the preflight, or the receipt contract.
