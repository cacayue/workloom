#!/usr/bin/env bash
set -euo pipefail

skill_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
wrapper="$skill_root/scripts/run-codebuddy-agent-cli.sh"
extractor="$skill_root/scripts/extract-codebuddy-result.py"
fixture_root="$(mktemp -d)"
trap 'rm -rf -- "$fixture_root"' EXIT

mkdir -p "$fixture_root/worktree"
git init -q "$fixture_root/worktree"
# A bare repository has no worktree regardless of the enclosing TMPDIR.
git init -q --bare "$fixture_root/non-worktree"

fake_cbc="$fixture_root/fake-codebuddy"
fake_calls="$fixture_root/fake-calls"
fake_env_out="$fixture_root/fake-env"
: >"$fake_calls"
: >"$fake_env_out"
printf '%s\n' \
  '#!/usr/bin/env bash' \
  'set -euo pipefail' \
  'case "${1:-}" in' \
  '  --version)' \
  "    printf '9.9.9 token=secret-token https://example.invalid/?api-key=url-secret&x=1\\n'" \
  '    exit 0' \
  '    ;;' \
  'esac' \
  "printf '%s\\n' \"\${1:-}\" >>\"\${FAKE_CBC_CALLS}\"" \
  "env | grep -E '^(CODEBUDDY_SESSION_ID|CODEBUDDY_CONVERSATION_MESSAGE_ID|CODEBUDDY_CONVERSATION_REQUEST_ID|CODEBUDDY_ROOT_REQUEST_ID|CODEBUDDY_PROJECT_DIR|CODEBUDDY_ARTIFACTS|BAGGAGE)=' >\"\${FAKE_CBC_ENV_OUT}\" || true" \
  'args=("$@")' \
  'for ((index = 0; index < ${#args[@]}; index++)); do' \
  '  if [[ "${args[$index]}" == "-p" || "${args[$index]}" == "--prompt" ]]; then' \
  '    if [[ "${args[$((index + 1))]:-}" == "exit-7" ]]; then exit 7; fi' \
  '  fi' \
  'done' \
  "printf 'FAKE_CBC_ARGS:'" \
  "printf ' %q' \"\$@\"" \
  "printf '\\n'" >"$fake_cbc"
chmod +x "$fake_cbc"

versionfail_cbc="$fixture_root/fake-codebuddy-versionfail"
printf '%s\n' \
  '#!/usr/bin/env bash' \
  'set -euo pipefail' \
  'case "${1:-}" in' \
  '  --version) printf "boom\\n" >&2; exit 3 ;;' \
  'esac' \
  "printf 'FAKE_SHOULD_NOT_RUN\\n'" >"$versionfail_cbc"
chmod +x "$versionfail_cbc"

export CODEBUDDY_SESSION_ID="parent-session-id"
export CODEBUDDY_CONVERSATION_MESSAGE_ID="parent-message-id"
export CODEBUDDY_CONVERSATION_REQUEST_ID="parent-request-id"
export CODEBUDDY_ROOT_REQUEST_ID="parent-root-request-id"
export CODEBUDDY_PROJECT_DIR="/parent/project"
export CODEBUDDY_ARTIFACTS="/parent/artifacts.jsonl"
export BAGGAGE="codebuddy.session_id=parent"

args_line() {
  printf '%s\n' "$1" | grep '^FAKE_CBC_ARGS:' || true
}

run_wrapper() {
  FAKE_CBC_CALLS="$fake_calls" FAKE_CBC_ENV_OUT="$fake_env_out" \
    bash "$wrapper" "$@"
}

expect_fail() {
  local label="$1"
  shift
  if run_wrapper "$@" >"$fixture_root/expect-fail.out" 2>"$fixture_root/expect-fail.err"; then
    printf 'expected failure but run succeeded: %s\n' "$label" >&2
    exit 1
  fi
  [[ "$(cat "$fixture_root/expect-fail.err")" == *"CBC_PREFLIGHT_FAILURE_CODE: INVALID_CONFIG"* ]]
}

default_output="$(run_wrapper \
  --cwd "$fixture_root/worktree" \
  --codebuddy-command "$fake_cbc" \
  --prompt 'implement focused fix')"

[[ "$default_output" == *"CBC_PREFLIGHT_RECEIPT_VERSION: 1"* ]]
[[ "$default_output" == *"CBC_PREFLIGHT_STATUS: READY"* ]]
[[ "$default_output" == *"CBC_CWD: $fixture_root/worktree"* ]]
[[ "$default_output" == *"CBC_VERSION: 9.9.9 token=[REDACTED]"* ]]
[[ "$default_output" != *"url-secret"* ]]
[[ "$default_output" == *"CBC_MODEL_SOURCE: default-deepseek-v4.1-flash"* ]]
[[ "$default_output" == *"CBC_REQUESTED_MODEL: ollama/deepseek-v4.1-flash:1017"* ]]
[[ "$default_output" == *"CBC_REQUESTED_EFFORT: max"* ]]
[[ "$default_output" == *"CBC_REQUESTED_PORT: auto-0"* ]]
[[ "$default_output" == *"CBC_PERMISSION_PROFILE: skip-permissions"* ]]
[[ "$default_output" == *"CBC_ENV_ISOLATION: parent-session-vars-cleared"* ]]
[[ "$default_output" == *"CBC_ROLE: none"* ]]
[[ "$default_output" == *"CBC_PROMPT: omitted"* ]]
[[ "$default_output" == *"CBC_EXIT_CODE: 0"* ]]
[[ ! -s "$fake_env_out" ]]
default_args="$(args_line "$default_output")"
[[ "$default_args" == *"--model ollama/deepseek-v4.1-flash:1017"* ]]
[[ "$default_args" == *" -y "* ]]
[[ "$(grep -o -- '-y' <<<"$default_args" | wc -l)" == "1" ]]
[[ "$default_args" == *"-p "* ]]
[[ "$default_args" == *"implement"* ]]
[[ "$default_args" == *"--effort max"* ]]
[[ "$default_args" == *"--port 0"* ]]

override_output="$(run_wrapper \
  --cwd "$fixture_root/worktree" \
  --codebuddy-command "$fake_cbc" \
  --require-approval \
  --prompt 'focused override' \
  -- --model deepseek-v4-pro --effort high --port 47311 --tools "Read,Grep,Glob")"

[[ "$override_output" == *"CBC_MODEL_SOURCE: caller-selected"* ]]
[[ "$override_output" == *"CBC_REQUESTED_MODEL: deepseek-v4-pro"* ]]
[[ "$override_output" == *"CBC_REQUESTED_EFFORT: high"* ]]
[[ "$override_output" == *"CBC_REQUESTED_PORT: 47311"* ]]
[[ "$override_output" == *"CBC_PERMISSION_PROFILE: require-approval"* ]]
[[ "$override_output" == *"CBC_REQUESTED_TOOLS: restrict:Read,Grep,Glob"* ]]
override_args="$(args_line "$override_output")"
override_args_plain="$(printf '%s' "$override_args" | tr -d '\\')"
[[ "$override_args" == *"--model deepseek-v4-pro"* ]]
[[ "$override_args" == *"--port 47311"* ]]
[[ "$override_args" != *"--port 0"* ]]
[[ "$override_args" != *" -y "* ]]
[[ "$override_args_plain" == *"--tools Read,Grep,Glob"* ]]

empty_tools_output="$(run_wrapper \
  --cwd "$fixture_root/worktree" \
  --codebuddy-command "$fake_cbc" \
  --prompt 'no builtin tools' \
  -- --tools "")"

[[ "$empty_tools_output" == *"CBC_REQUESTED_TOOLS: restrict:none"* ]]
[[ "$(args_line "$empty_tools_output")" == *"--tools ''"* ]]

explicit_skip_output="$(run_wrapper \
  --cwd "$fixture_root/worktree" \
  --codebuddy-command "$fake_cbc" \
  --prompt 'caller skip' \
  -- -y)"

[[ "$explicit_skip_output" == *"CBC_PERMISSION_PROFILE: skip-permissions-explicit"* ]]
explicit_skip_args="$(args_line "$explicit_skip_output")"
[[ "$(grep -o -- '-y' <<<"$explicit_skip_args" | wc -l)" == "1" ]]

mode_output="$(run_wrapper \
  --cwd "$fixture_root/worktree" \
  --codebuddy-command "$fake_cbc" \
  --prompt 'mode policy' \
  -- --permission-mode acceptEdits)"

[[ "$mode_output" == *"CBC_PERMISSION_PROFILE: permission-mode:acceptEdits"* ]]
[[ "$(args_line "$mode_output")" != *" -y "* ]]

set +e
exit7_output="$(run_wrapper \
  --cwd "$fixture_root/worktree" \
  --codebuddy-command "$fake_cbc" \
  --prompt 'exit-7' 2>&1)"
exit7_status=$?
set -e
[[ "$exit7_output" == *"CBC_EXIT_CODE: 7"* ]]
[[ "$exit7_status" == "7" ]]

role_output="$(run_wrapper \
  --cwd "$fixture_root/worktree" \
  --codebuddy-command "$fake_cbc" \
  --role collector \
  --prompt 'collect evidence')"

[[ "$role_output" == *"CBC_ROLE: collector"* ]]
[[ "$role_output" == *"CBC_ROLE_SOURCE: $skill_root/roles/collector.md"* ]]
role_args="$(args_line "$role_output")"
[[ "$role_args" == *"--append-system-prompt"* ]]
[[ "$role_args" == *"Collector"* ]]

cat >"$fixture_root/role.toml" <<'TOML'
developer_instructions = "Follow the fixture TOML role instructions."
TOML
toml_output="$(run_wrapper \
  --cwd "$fixture_root/worktree" \
  --codebuddy-command "$fake_cbc" \
  --role-file "$fixture_root/role.toml" \
  --prompt 'toml role')"

[[ "$toml_output" == *"CBC_ROLE: custom"* ]]
[[ "$(args_line "$toml_output")" == *"Follow the fixture TOML role instructions."* ]]

cat >"$fixture_root/bad-role.toml" <<'TOML'
name = "bad-role"
TOML
if run_wrapper --cwd "$fixture_root/worktree" --codebuddy-command "$fake_cbc" \
  --role-file "$fixture_root/bad-role.toml" --prompt 'bad toml' >/dev/null 2>"$fixture_root/bad-role.err"; then
  printf 'expected bad TOML role to fail\n' >&2
  exit 1
fi
[[ "$(cat "$fixture_root/bad-role.err")" == *"CBC_PREFLIGHT_FAILURE_CODE: INVALID_CONFIG"* ]]

session_output="$(run_wrapper \
  --cwd "$fixture_root/worktree" \
  --codebuddy-command "$fake_cbc" \
  --prompt 'continue session' \
  -- --resume order-fix-001)"

[[ "$session_output" == *"CBC_REQUESTED_SESSION: mode=resume,id=order-fix-001"* ]]
[[ "$(args_line "$session_output")" == *"--resume order-fix-001"* ]]

if run_wrapper --cwd "$fixture_root/worktree" --codebuddy-command "$versionfail_cbc" \
  --prompt 'version probe fails' >"$fixture_root/versionfail.out" 2>"$fixture_root/versionfail.err"; then
  printf 'expected version probe failure\n' >&2
  exit 1
fi
[[ "$(cat "$fixture_root/versionfail.err")" == *"CBC_PREFLIGHT_FAILURE_CODE: BINARY_UNAVAILABLE"* ]]
[[ "$(cat "$fixture_root/versionfail.out")" != *"FAKE_SHOULD_NOT_RUN"* ]]
[[ "$(wc -l <"$fake_calls")" -ge 1 ]]

expect_fail "invalid effort" --cwd "$fixture_root/worktree" --codebuddy-command "$fake_cbc" \
  --prompt 'bad effort' -- --effort turbo
expect_fail "require-approval with -y" --cwd "$fixture_root/worktree" --codebuddy-command "$fake_cbc" \
  --require-approval --prompt 'conflict' -- -y
expect_fail "require-approval with bypassPermissions" --cwd "$fixture_root/worktree" --codebuddy-command "$fake_cbc" \
  --require-approval --prompt 'conflict' -- --permission-mode bypassPermissions
expect_fail "invalid permission mode" --cwd "$fixture_root/worktree" --codebuddy-command "$fake_cbc" \
  --prompt 'bad mode' -- --permission-mode nonsense
expect_fail "model without value" --cwd "$fixture_root/worktree" --codebuddy-command "$fake_cbc" \
  --prompt 'missing value' -- --model
expect_fail "resume without value" --cwd "$fixture_root/worktree" --codebuddy-command "$fake_cbc" \
  --prompt 'missing resume' -- --resume
expect_fail "port out of range" --cwd "$fixture_root/worktree" --codebuddy-command "$fake_cbc" \
  --prompt 'bad port' -- --port 99999
expect_fail "invalid model charset" --cwd "$fixture_root/worktree" --codebuddy-command "$fake_cbc" \
  --prompt 'bad model' -- --model "bad model"
expect_fail "non-worktree cwd" --cwd "$fixture_root/non-worktree" --codebuddy-command "$fake_cbc" --prompt 'nope'
expect_fail "missing prompt" --cwd "$fixture_root/worktree" --codebuddy-command "$fake_cbc"
expect_fail "unknown role" --cwd "$fixture_root/worktree" --codebuddy-command "$fake_cbc" \
  --role does-not-exist --prompt 'unknown role'

cat >"$fixture_root/extract-in.out" <<'EOF'
CBC_PREFLIGHT_STATUS: READY
CBC_REQUESTED_SESSION: mode=explicit,id=[REDACTED]
[
  {"type": "assistant", "content": [{"type": "output_text", "text": "payload"}]},
  {"type": "result", "result": "EXTRACT-OK", "is_error": false, "num_turns": 2, "permission_denials": []}
]
CBC_EXIT_CODE: 0
EOF
extract_output="$(python3 "$extractor" "$fixture_root/extract-in.out")"
[[ "$extract_output" == *'"result": "EXTRACT-OK"'* ]]
[[ "$extract_output" == *'"num_turns": 2'* ]]
[[ "$extract_output" == *'"is_error": false'* ]]

printf 'CBC_PREFLIGHT_STATUS: READY\nplain text only\n' >"$fixture_root/extract-text.out"
if python3 "$extractor" "$fixture_root/extract-text.out" >/dev/null 2>&1; then
  printf 'expected text output to fail extraction\n' >&2
  exit 1
fi

# Copy the documented shell argv, changing only fixture coordinates/executable.
mkdir -p "$fixture_root/worktree/.codex/agents"
printf 'developer_instructions = "Fixture reviewer"\n' >"$fixture_root/worktree/.codex/agents/code-reviewer.toml"
mapfile -d '' -t examples < <(python3 - "$skill_root/references/roles.md" <<'PY'
import pathlib, re, sys
for block in re.findall(r"```bash\n(.*?)```", pathlib.Path(sys.argv[1]).read_text(), re.S):
    sys.stdout.write(block + "\0")
PY
)
[[ "${#examples[@]}" == 2 ]]
for example in "${examples[@]}"; do
  mapfile -d '' -t example_args < <(python3 - "$example" <<'PY'
import shlex, sys
for arg in shlex.split(sys.argv[1].replace("\\\n", ""))[2:]:
    sys.stdout.write(arg + "\0")
PY
  )
  example_args[1]="$fixture_root/worktree"
  example_output="$(run_wrapper --codebuddy-command "$fake_cbc" "${example_args[@]}")"
  [[ "$example_output" == *"CBC_PERMISSION_PROFILE: require-approval"* ]]
  [[ "$(args_line "$example_output")" != *" -y "* ]]
done

before_rejections="$(wc -l <"$fake_calls")"
for misplaced in --require-approval --cwd --prompt --role --role-file --interactive --codebuddy-command --no-preflight; do
  expect_fail "misplaced $misplaced" --cwd "$fixture_root/worktree" --codebuddy-command "$fake_cbc" \
    --prompt 'misplaced wrapper option' -- "$misplaced"
done
[[ "$(wc -l <"$fake_calls")" == "$before_rejections" ]]
help_output="$(run_wrapper --help)"
[[ "$help_output" == *"Wrapper options:"* ]]
native_help="$(run_wrapper --cwd "$fixture_root/worktree" --codebuddy-command "$fake_cbc" --prompt 'help' -- --help)"
[[ "$(args_line "$native_help")" == *"--help"* ]]

printf 'codebuddy-agent-cli focused checks: PASS\n'
