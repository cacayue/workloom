# Pi Agent CLI Model Profiles

Select profiles by the task's primary work shape. The Pi CLI remains a native
argument forwarder, so each profile resolves to ordinary `--model` and
`--thinking` options.

| Profile | Model | Thinking | Primary work |
| --- | --- | --- | --- |
| `frontend` | `ollama/deepseek-v4.1-flash:1017` | `max` | UI changes, visual fidelity, screenshots, and image-aware implementation. |
| `backend` | `openai/gpt-6.1-sol` | `high` | APIs, data behavior, tests, and command-driven coding tasks. |
| `lookup` | `openai-codex/gpt-6-luna` | `xhigh` | Direct source lookup, references, inventories, and evidence collection. |
| `investigate` | `ollama/deepseek-v4.1-flash:1017` | `high` | Cross-module diagnosis and evidence synthesis. |
| `default` | `ollama/deepseek-v4.1-flash:1017` | `max` | Tasks without a resolved semantic profile. |

## Configuration prerequisite

Confirm that the installed Pi model registry supports the selected provider/model
and that its provider authentication is available. For screenshot or image-aware
work, also confirm image-input support for the selected frontend model. A local
registry entry or wrapper preflight alone does not prove a successful provider turn.

## Invocation pattern

Pass the recommended options after the wrapper's `--` separator. Explicit
caller-provided `--model` and `--thinking` values define the effective runtime
selection. The wrapper supplies the `default` model when `--model` is absent
and supplies `max` when `--thinking` is absent.

```bash
bash .agents/skills/delivery-operations/pi-agent-cli/scripts/run-pi-agent-cli.sh \
  --cwd . \
  --prompt "Fix the responsive checkout layout and run the focused test" \
  -- --model ollama/deepseek-v4.1-flash:1017 --thinking max
```
