# CodeBuddy Agent CLI Model Profiles

The delegated-run mandate is `ollama/deepseek-v4.1-flash:1017` at `--effort max`. The
wrapper supplies this pair whenever the caller omits native `--model` or
`--effort`, so there is no multi-profile table to resolve. Caller-provided
native options always define the effective runtime selection.

| Profile | Native options | Primary work |
| --- | --- | --- |
| `default` | `--model ollama/deepseek-v4.1-flash:1017 --effort max` | Every delegated task unless the caller overrides the pair. |

## Overrides

Pass replacement options after the wrapper's `--` separator.

```bash
bash .agents/skills/agent-tools/codebuddy-agent-cli/scripts/run-codebuddy-agent-cli.sh \
  --cwd . \
  --prompt "Verify the cache invalidation change end to end" \
  -- --model deepseek-v4-pro --effort xhigh
```

Use `codebuddy --help` output as the authoritative model list for the installed
version. The wrapper validates model charset only, so a well-formed but
unsupported model ID fails at the provider call, not in preflight. The receipt
records `CBC_MODEL_SOURCE: caller-selected` when an override is in effect.

## Effort ladder

| Effort | Use for |
| --- | --- |
| `minimal` / `low` | Mechanical edits and bounded fact lookups where latency dominates. |
| `medium` / `high` | Ordinary implementation and review tasks. |
| `xhigh` / `max` | Cross-module diagnosis, ambiguous requirements, and final verification passes. |

The default stays `max`. Lowering effort trades depth for latency, so make it
only when the task shape justifies it.
