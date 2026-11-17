# Antigravity CLI modes

Use the wrapper from the target worktree. Both wrappers add
`--dangerously-skip-permissions` by default.

## WSL Bash

Use the Bash forwarder when working in WSL:

```bash
bash .agents/skills/agent-tools/antigravity-agent-cli/scripts/run-agy-agent.sh \
  --cwd <worktree> \
  --prompt "<task>" \
  --model <id> \
  --effort high \
  --mode accept-edits
```

The Bash wrapper consumes `--cwd`, `--require-approval`, `--agy-command`, and
`--help`. It forwards every other argument to `agy` in its original order, so
new native `agy` options work without a wrapper update. Use `--` before native
arguments when their spelling overlaps with a wrapper option.

```bash
bash .agents/skills/agent-tools/antigravity-agent-cli/scripts/run-agy-agent.sh \
  --cwd . \
  -- --input-format stream-json --output-format stream-json
```

Call `agy --dangerously-skip-permissions` directly from a worktree for a bare
interactive session.

## PowerShell

| Goal | Wrapper option | Native agy behavior |
| --- | --- | --- |
| One task | `-Prompt <text>` | `--prompt <text>` |
| Interactive task | `-Interactive` | `--prompt-interactive <text>` |
| Continue latest | `-ContinueRun` | `--continue` |
| Continue named session | `-Conversation <id>` | `--conversation <id>` |
| Select model | `-Model <id>` | `--model <id>` |
| Select effort | `-Effort low|medium|high` | `--effort <level>` |
| Set execution mode | `-Mode accept-edits|plan` | `--mode <mode>` |
| Restrict terminal | `-Sandbox` | `--sandbox` |
| Add a workspace | `-AgyArgs @("--add-dir", "<path>")` | `--add-dir <path>` |
| Request native approval | `-RequireApproval` | omit auto-approval option |

Keep input intended for the model in `-Prompt` or `-PromptFile`. Keep native
CLI switches in wrapper parameters or `-AgyArgs`; place `-AgyArgs` last so it
collects every remaining native option with its values.

The current supported options come from `agy --help`. Re-run that command
before adding a newly released option to the Skill documentation.
