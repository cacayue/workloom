# Pi Agent CLI Roles

Roles are system-prompt additions. Choose the smallest role that matches the
required artifact.

| Role | Primary artifact | Typical profile |
| --- | --- | --- |
| `collector` | Traceable facts, sources, and unknowns | `lookup` |
| `context-manager` | Compact context packet for downstream agents | `lookup` |
| `investigator` | Evidence-backed findings, conflicts, and risks | `investigate` |
| `worker` | Authorized changes and focused verification | `frontend` or `backend` |

The caller retains scope, runtime permission, review, and acceptance authority.
Native Pi options exclusively control tools, models, writable capability,
sessions, extensions, and approval.

Built-in role files live in `roles/` inside this skill. Import and review an
external role into the repository before runtime use, then invoke it by stable
name with `--role <name>`. This keeps commands portable across worktrees and
machines.

## Built-in role

```bash
bash .agents/skills/delivery-operations/pi-agent-cli/scripts/run-pi-agent-cli.sh \
  --cwd . \
  --role context-manager \
  --prompt "Package the collected evidence for the next agent" \
  -- --model openai-codex/gpt-6-luna --thinking xhigh \
     --tools read,grep,find,ls --no-extensions --no-skills
```

## Additional project role

`--role-file` accepts UTF-8 Markdown and text as the complete role instructions.
For a Codex `.toml` agent template, only the top-level
`developer_instructions` string is appended; model, reasoning, sandbox, and MCP
fields remain informational.

```bash
bash .agents/skills/delivery-operations/pi-agent-cli/scripts/run-pi-agent-cli.sh \
  --cwd . \
  --role-file .codex/agents/docs-researcher.toml \
  --prompt "Collect the official sources for the issue review" \
  -- --model openai-codex/gpt-6-luna --thinking xhigh \
     --tools read,grep,find,ls
```

Use version-pinned, reviewed templates when roles originate outside the current
repository. Keep their source revision and license beside the imported role.
Persist detailed findings at the artifact path supplied in the task prompt so
the parent agent can review them independently.
