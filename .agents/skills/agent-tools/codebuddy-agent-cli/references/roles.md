# CodeBuddy Agent CLI Roles

Roles are system-prompt additions delivered through `--append-system-prompt`.
Choose the smallest role that matches the required artifact.

| Role | Primary artifact | Typical task |
| --- | --- | --- |
| `collector` | Traceable facts, sources, and unknowns | Evidence collection with read-only tools |
| `context-manager` | Compact context packet for downstream agents | Handoff preparation |
| `investigator` | Evidence-backed findings, conflicts, and risks | Root-cause analysis |
| `worker` | Authorized changes and focused verification | Implementation |

The caller retains scope, runtime permission, review, and acceptance authority.
Native CodeBuddy options exclusively control tools, models, sessions, sandbox,
and approval.

Built-in role files live in `roles/` inside this skill. Import and review an
external role into the repository before runtime use, then invoke it by stable
name with `--role <name>`. This keeps commands portable across worktrees and
machines.

## Built-in role

```bash
bash .agents/skills/agent-tools/codebuddy-agent-cli/scripts/run-codebuddy-agent-cli.sh \
  --cwd . \
  --role context-manager \
  --prompt "Package the collected evidence for the next agent" \
  --require-approval \
  -- --output-format json
```

## Additional project role

`--role-file` accepts UTF-8 Markdown and text as the complete role instructions.
For a Codex `.toml` agent template, only the top-level
`developer_instructions` string is appended; model, reasoning, sandbox, and MCP
fields remain informational.

```bash
bash .agents/skills/agent-tools/codebuddy-agent-cli/scripts/run-codebuddy-agent-cli.sh \
  --cwd . \
  --role-file .codex/agents/code-reviewer.toml \
  --prompt "Collect the official sources for the issue review" \
  --require-approval \
  -- --tools "Read,Grep,Glob"
```

Use version-pinned, reviewed templates when roles originate outside the current
repository. Keep their source revision and license beside the imported role.
Persist detailed findings at the artifact path supplied in the task prompt so
the parent agent can review them independently.
