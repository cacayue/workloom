#!/usr/bin/env bash
set -euo pipefail

skill_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
wrapper="$skill_root/scripts/run-pi-agent-cli.sh"
fixture_root="$(mktemp -d)"
trap 'rm -rf -- "$fixture_root"' EXIT

mkdir -p "$fixture_root/worktree"
git init -q "$fixture_root/worktree"
fake_pi="$fixture_root/fake-pi"
fake_pi_calls="$fixture_root/fake-pi-model-calls"
: >"$fake_pi_calls"
export FAKE_PI_MODEL_CALLS="$fake_pi_calls"
printf '%s\n' \
  '#!/usr/bin/env bash' \
  'set -euo pipefail' \
  'case "${1:-}" in' \
  '  --version)' \
  "    printf '9.9.9 token=secret-token https://example.invalid/?api-key=url-secret&x=1\\n'" \
  '    exit 0' \
  '    ;;' \
  'esac' \
  'printf "%s\\n" "${FAKE_PI_MODEL_CALLS}" >>"${FAKE_PI_MODEL_CALLS}"' \
  'args=("$@")' \
  'for ((index = 0; index < ${#args[@]}; index++)); do' \
  '  if [[ "${args[$index]}" == "--append-system-prompt" ]]; then' \
  '    role_path="${args[$((index + 1))]}"' \
  '    role_content="$(<"$role_path")"' \
  "    printf 'FAKE_PI_ROLE: %q\\n' \"\$role_content\"" \
  '  fi' \
  'done' \
  "printf 'FAKE_PI_ARGS:'" \
  "printf ' %q' \"\$@\"" \
  "printf '\\n'" >"$fake_pi"
chmod +x "$fake_pi"

model_call_count() {
  wc -l <"$fake_pi_calls" | tr -d ' '
}

one_shot_output="$(bash "$wrapper" \
  --cwd "$fixture_root/worktree" \
  --pi-command "$fake_pi" \
  --prompt 'implement focused fix' \
  --model 'openai-codex/gpt-6-luna' \
  --thinking xhigh \
  -- --session-id run-001 --session-dir "$fixture_root/session")"

[[ "$one_shot_output" == *"PI_PREFLIGHT_RECEIPT_VERSION: 1"* ]]
[[ "$one_shot_output" == *"PI_PREFLIGHT_STATUS: READY"* ]]
[[ "$one_shot_output" == *"PI_CWD: $fixture_root/worktree"* ]]
[[ "$one_shot_output" == *"PI_GIT_ROOT: $fixture_root/worktree"* ]]
[[ "$one_shot_output" == *"PI_VERSION: 9.9.9 token=[REDACTED]"* ]]
[[ "$one_shot_output" != *"url-secret"* ]]
[[ "$one_shot_output" == *"PI_MODEL_SOURCE: caller-selected"* ]]
[[ "$one_shot_output" == *"PI_REQUESTED_MODEL: openai-codex/gpt-6-luna"* ]]
[[ "$one_shot_output" == *"PI_REQUESTED_THINKING: xhigh"* ]]
[[ "$one_shot_output" == *"PI_REQUESTED_TOOLS: unspecified"* ]]
[[ "$one_shot_output" == *"PI_REQUESTED_SESSION: mode=explicit,id=run-001,dir=session"* ]]
[[ "$one_shot_output" == *"PI_PROVIDER_RECEIPT: unavailable"* ]]
[[ "$one_shot_output" == *"PI_PREFLIGHT_SESSION: not-created"* ]]
[[ "$one_shot_output" == *"PI_PREFLIGHT_MODEL: not-started"* ]]
! printf '%s\n' "$one_shot_output" | grep -q '^PI_ARGS:'
[[ "$one_shot_output" == *"PI_PROMPT: omitted"* ]]
[[ "$(printf '%s\n' "$one_shot_output" | grep '^PI_')" != *"focused fix"* ]]
[[ "$one_shot_output" == *"PI_ROLE: none"* ]]
[[ "$one_shot_output" == *"PI_ROLE_SOURCE: none"* ]]
[[ "$one_shot_output" == *"FAKE_PI_ARGS: --approve --model openai-codex/gpt-6-luna --thinking xhigh --session-id run-001 --session-dir $fixture_root/session --print implement\\ focused\\ fix"* ]]
[[ "$one_shot_output" == *"PI_EXIT_CODE: 0"* ]]

default_model_output="$(bash "$wrapper" \
  --cwd "$fixture_root/worktree" \
  --pi-command "$fake_pi" \
  --prompt 'use configured defaults')"

[[ "$default_model_output" == *"PI_MODEL_SOURCE: default-deepseek-flash"* ]]
[[ "$default_model_output" == *"PI_REQUESTED_MODEL: ollama/deepseek-v4.1-flash:1017"* ]]
[[ "$default_model_output" == *"PI_REQUESTED_THINKING: max"* ]]
[[ "$default_model_output" == *"FAKE_PI_ARGS: --model ollama/deepseek-v4.1-flash:1017 --approve --print use\\ configured\\ defaults --thinking max"* ]]

explicit_thinking_output="$(bash "$wrapper" \
  --cwd "$fixture_root/worktree" \
  --pi-command "$fake_pi" \
  --prompt 'use requested thinking' \
  --thinking high)"

[[ "$explicit_thinking_output" == *"PI_MODEL_SOURCE: default-deepseek-flash"* ]]
[[ "$explicit_thinking_output" == *"FAKE_PI_ARGS: --model ollama/deepseek-v4.1-flash:1017 --approve --thinking high --print use\\ requested\\ thinking"* ]]

explicit_model_output="$(bash "$wrapper" \
  --cwd "$fixture_root/worktree" \
  --pi-command "$fake_pi" \
  --prompt 'use requested model' \
  --model openai/gpt-6.1-sol --thinking high)"

[[ "$explicit_model_output" == *"PI_MODEL_SOURCE: caller-selected"* ]]
[[ "$explicit_model_output" == *"FAKE_PI_ARGS: --approve --model openai/gpt-6.1-sol --thinking high --print use\\ requested\\ model"* ]]

builtin_role_output="$(bash "$wrapper" \
  --cwd "$fixture_root/worktree" \
  --pi-command "$fake_pi" \
  --role collector \
  --prompt 'collect repository evidence' \
  -- --tools read,grep,find,ls)"

[[ "$builtin_role_output" == *"PI_ROLE: collector"* ]]
[[ "$builtin_role_output" == *"PI_ROLE_SOURCE: $skill_root/roles/collector.md"* ]]
[[ "$builtin_role_output" == *"PI_REQUESTED_TOOLS: include:read,grep,find,ls"* ]]
[[ "$builtin_role_output" == *"PI_ROLE_FIELDS_CONSUMED: developer_instructions"* ]]
[[ "$builtin_role_output" == *"PI_ROLE_FIELDS_METADATA: name,description,model,model_reasoning_effort,sandbox_mode,mcp"* ]]
[[ "$builtin_role_output" == *"FAKE_PI_ROLE:"*"Collector"* ]]
[[ "$builtin_role_output" == *"FAKE_PI_ARGS: --model ollama/deepseek-v4.1-flash:1017 --approve --append-system-prompt "* ]]
[[ "$builtin_role_output" == *"--tools read\\,grep\\,find\\,ls --print collect\\ repository\\ evidence --thinking max"* ]]

context_role_output="$(bash "$wrapper" \
  --cwd "$fixture_root/worktree" \
  --pi-command "$fake_pi" \
  --role context-manager \
  --prompt 'package context for handoff')"

[[ "$context_role_output" == *"PI_ROLE: context-manager"* ]]
[[ "$context_role_output" == *"PI_ROLE_SOURCE: $skill_root/roles/context-manager.toml"* ]]
[[ "$context_role_output" == *"FAKE_PI_ROLE:"*"context"*"packaging"* ]]
[[ "$context_role_output" != *"gpt-5.6-luna"* ]]

printf '%s\n' \
  'name = "custom-auditor"' \
  'model = "ignored/model"' \
  'developer_instructions = "Custom auditor instructions."' \
  >"$fixture_root/worktree/custom-role.toml"

custom_role_output="$(bash "$wrapper" \
  --cwd "$fixture_root/worktree" \
  --pi-command "$fake_pi" \
  --role-file custom-role.toml \
  --prompt 'review evidence')"

[[ "$custom_role_output" == *"PI_ROLE: custom"* ]]
[[ "$custom_role_output" == *"PI_ROLE_SOURCE: $fixture_root/worktree/custom-role.toml"* ]]
[[ "$custom_role_output" == *"PI_ROLE_FIELDS_CONSUMED: developer_instructions"* ]]
[[ "$custom_role_output" == *"FAKE_PI_ROLE:"*"Custom"*"auditor"*"instructions."* ]]
[[ "$custom_role_output" != *"ignored/model"* ]]

interactive_output="$(bash "$wrapper" \
  --cwd "$fixture_root/worktree" \
  --pi-command "$fake_pi" \
  --interactive \
  --require-approval \
  -- --continue)"

[[ "$interactive_output" == *"FAKE_PI_ARGS: --model ollama/deepseek-v4.1-flash:1017 --continue --thinking max"* ]]
[[ "$interactive_output" != *"--approve"* ]]
[[ "$interactive_output" != *"--print"* ]]

role_interactive_output="$(bash "$wrapper" \
  --cwd "$fixture_root/worktree" \
  --pi-command "$fake_pi" \
  --interactive \
  --role investigator \
  -- --model ollama/deepseek-v4.1-flash:1017 --thinking high)"

[[ "$role_interactive_output" == *"PI_ROLE: investigator"* ]]
[[ "$role_interactive_output" == *"FAKE_PI_ROLE:"*"Investigator"* ]]
role_interactive_args="$(printf '%s\n' "$role_interactive_output" | grep '^FAKE_PI_ARGS:')"
[[ "$role_interactive_args" == *"--model ollama/deepseek-v4.1-flash:1017 --thinking high"* ]]
[[ "$role_interactive_args" != *"--print"* ]]

if bash "$wrapper" \
  --cwd "$fixture_root/worktree" \
  --pi-command "$fake_pi" \
  --role missing-role \
  --prompt 'must fail' >"$fixture_root/missing-role.out" 2>&1; then
  printf 'expected missing role invocation to fail\n' >&2
  exit 1
fi
grep -Fq 'Unknown built-in role: missing-role' "$fixture_root/missing-role.out"

printf 'name = "missing-instructions"\n' >"$fixture_root/worktree/invalid-role.toml"
if bash "$wrapper" \
  --cwd "$fixture_root/worktree" \
  --pi-command "$fake_pi" \
  --role-file invalid-role.toml \
  --prompt 'must fail' >"$fixture_root/invalid-role.out" 2>&1; then
  printf 'expected invalid TOML role invocation to fail\n' >&2
  exit 1
fi
grep -Fq 'TOML role requires a string developer_instructions field' "$fixture_root/invalid-role.out"

if bash "$wrapper" \
  --cwd "$fixture_root/worktree" \
  --pi-command "$fake_pi" \
  --role collector \
  --role-file custom-role.toml \
  --prompt 'must fail' >"$fixture_root/conflicting-role.out" 2>&1; then
  printf 'expected conflicting role options to fail\n' >&2
  exit 1
fi
grep -Fq -- '--role and --role-file cannot be combined' "$fixture_root/conflicting-role.out"

mkdir -p "$fixture_root/worktree/nested" "$fixture_root/non-repo"
baseline_model_calls="$(model_call_count)"
if bash "$wrapper" \
  --cwd "$fixture_root/worktree/nested" \
  --pi-command "$fake_pi" \
  --prompt 'must fail' >"$fixture_root/nested-cwd.out" 2>&1; then
  printf 'expected nested cwd invocation to fail\n' >&2
  exit 1
fi
grep -Fq 'REPOSITORY_IDENTITY_MISMATCH' "$fixture_root/nested-cwd.out"
[[ "$(model_call_count)" == "$baseline_model_calls" ]]

if bash "$wrapper" \
  --cwd "$fixture_root/non-repo" \
  --pi-command "$fake_pi" \
  --prompt 'must fail' >"$fixture_root/non-repo.out" 2>&1; then
  printf 'expected non-repository invocation to fail\n' >&2
  exit 1
fi
grep -Fq 'Cwd is not a Git worktree' "$fixture_root/non-repo.out"
[[ "$(model_call_count)" == "$baseline_model_calls" ]]

if bash "$wrapper" \
  --cwd "$fixture_root/worktree" \
  --pi-command "$fake_pi" \
  --thinking unsupported \
  -- --session-dir "$fixture_root/blocked-session" >"$fixture_root/invalid-thinking.out" 2>&1; then
  printf 'expected invalid thinking invocation to fail\n' >&2
  exit 1
fi
grep -Fq 'thinking must be off' "$fixture_root/invalid-thinking.out"
[[ "$(model_call_count)" == "$baseline_model_calls" ]]
[[ ! -e "$fixture_root/blocked-session" ]]

if bash "$wrapper" \
  --pi-command "$fake_pi" \
  --prompt 'must fail' >"$fixture_root/missing-cwd.out" 2>&1; then
  printf 'expected missing cwd invocation to fail\n' >&2
  exit 1
fi
grep -Fq -- '--cwd is required' "$fixture_root/missing-cwd.out"
[[ "$(model_call_count)" == "$baseline_model_calls" ]]

if bash "$wrapper" \
  --cwd "$fixture_root/worktree" \
  --pi-command "$fake_pi" \
  --model 'bad model' \
  --prompt 'must fail' >"$fixture_root/invalid-model.out" 2>&1; then
  printf 'expected invalid model invocation to fail\n' >&2
  exit 1
fi
grep -Fq 'model contains an unsupported value' "$fixture_root/invalid-model.out"
[[ "$(model_call_count)" == "$baseline_model_calls" ]]

if bash "$wrapper" \
  --cwd "$fixture_root/worktree" \
  --pi-command "$fixture_root/missing-pi" \
  --prompt 'must fail' >"$fixture_root/missing-pi.out" 2>&1; then
  printf 'expected missing executable invocation to fail\n' >&2
  exit 1
fi
grep -Fq 'BINARY_UNAVAILABLE' "$fixture_root/missing-pi.out"
[[ "$(model_call_count)" == "$baseline_model_calls" ]]

if bash "$wrapper" \
  --cwd "$fixture_root/worktree" \
  --pi-command "$fake_pi" \
  --no-preflight >"$fixture_root/no-preflight.out" 2>&1; then
  printf 'expected preflight bypass to fail\n' >&2
  exit 1
fi
grep -Fq -- '--no-preflight is not supported' "$fixture_root/no-preflight.out"
[[ "$(model_call_count)" == "$baseline_model_calls" ]]

redaction_output="$(bash "$wrapper" \
  --cwd "$fixture_root/worktree" \
  --pi-command "$fake_pi" \
  --prompt 'Authorization=Bearer secret-token')"
redacted_receipt="$(printf '%s\n' "$redaction_output" | grep '^PI_')"
[[ "$redacted_receipt" == *"PI_PROMPT: omitted"* ]]
[[ "$redacted_receipt" != *"secret-token"* ]]

printf 'run-pi-agent-cli.test.sh: PASS\n'
