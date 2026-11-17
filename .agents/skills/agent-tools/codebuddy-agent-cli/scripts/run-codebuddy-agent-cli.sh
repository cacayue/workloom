#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: bash run-codebuddy-agent-cli.sh [wrapper options] [codebuddy options]

Wrapper options:
  --cwd <path>                Target Git worktree root (required)
  --prompt <text>             Run one non-interactive CodeBuddy turn
  --role <name>               Append a project-local built-in role
  --role-file <path>          Append a Markdown, text, or Codex TOML role
  --interactive               Start CodeBuddy's native interactive session
  --require-approval          Omit the default -y auto-approval
  --codebuddy-command <path>  codebuddy executable for testing or a custom install
  --help                      Show this help

The target must be supplied explicitly with --cwd. Preflight always runs before
CodeBuddy and prints a sanitized CBC receipt; the prompt and raw native argument
list are never printed.

Every other argument is forwarded to codebuddy unchanged. Use -- to begin an
explicit native CodeBuddy argument list. Wrapper-only option tokens must appear
before --; misplaced tokens are rejected. Native --help remains available after --.

Calls without native --model, --effort, and --port options receive
--model ollama/deepseek-v4.1-flash:1017 --effort max --port 0. The wrapper adds -y unless
the caller passes -y/--permission-mode or --require-approval; conflicting
permission options fail preflight. Native caller options always take
precedence.
EOF
}

fail() {
  printf 'codebuddy-agent-cli: %s\n' "$1" >&2
  exit 2
}

cwd=""
cwd_explicit=0
prompt=""
role=""
role_file=""
interactive=0
require_approval=0
cbc_command="codebuddy"
native_args=()
skill_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
role_reader="$skill_root/scripts/read-codebuddy-role.py"
role_prompt_file=""
source "$skill_root/scripts/codebuddy-agent-cli-preflight.sh"

cleanup() {
  if [[ -n "$role_prompt_file" && -f "$role_prompt_file" ]]; then
    rm -f -- "$role_prompt_file"
  fi
}
trap cleanup EXIT

while (($#)); do
  case "$1" in
    --cwd)
      (($# >= 2)) || fail "--cwd requires a path."
      cwd="$2"
      cwd_explicit=1
      shift 2
      ;;
    --prompt)
      (($# >= 2)) || fail "--prompt requires text."
      prompt="$2"
      shift 2
      ;;
    --role)
      (($# >= 2)) || fail "--role requires a name."
      role="$2"
      shift 2
      ;;
    --role-file)
      (($# >= 2)) || fail "--role-file requires a path."
      role_file="$2"
      shift 2
      ;;
    --interactive)
      interactive=1
      shift
      ;;
    --require-approval)
      require_approval=1
      shift
      ;;
    --codebuddy-command)
      (($# >= 2)) || fail "--codebuddy-command requires a path."
      cbc_command="$2"
      shift 2
      ;;
    --no-preflight)
      preflight_fail "INVALID_CONFIG" "--no-preflight is not supported; preflight is mandatory."
      ;;
    --help|-h)
      usage
      exit 0
      ;;
    --)
      shift
      for arg in "$@"; do
        case "${arg%%=*}" in
          --cwd|--prompt|--role|--role-file|--interactive|--require-approval|--codebuddy-command|--no-preflight)
            preflight_fail "INVALID_CONFIG" "Wrapper-only option ${arg%%=*} must appear before --."
            ;;
        esac
      done
      native_args+=("$@")
      break
      ;;
    *)
      native_args+=("$1")
      shift
      ;;
  esac
done

run_preflight

if [[ "$role_label" != "none" ]]; then
  role_prompt_file="$(mktemp "${TMPDIR:-/tmp}/codebuddy-agent-cli-role.XXXXXX")"
  chmod 600 "$role_prompt_file"
  if ! "$role_reader" "$role_source" >"$role_prompt_file"; then
    fail "Unable to load role: $role_source"
  fi
  native_args=(--append-system-prompt "$(<"$role_prompt_file")" "${native_args[@]}")
fi

if ((wrapper_adds_skip == 1)); then
  native_args=(-y "${native_args[@]}")
fi
if [[ -n "$prompt" ]]; then
  native_args+=(-p "$prompt")
fi
if ((has_model == 0)); then
  native_args=(--model "$requested_model" "${native_args[@]}")
fi
if ((has_effort == 0)); then
  native_args+=(--effort "$requested_effort")
fi
if ((has_port == 0)); then
  native_args+=(--port 0)
fi

# Parent CodeBuddy sessions export session-trace variables and hold a stable
# Web UI port. Clearing the trace variables keeps the delegated run an
# independent session; the default --port 0 keeps it off the parent's port.
launch_env=(
  env
  -u CODEBUDDY_SESSION_ID
  -u CODEBUDDY_CONVERSATION_MESSAGE_ID
  -u CODEBUDDY_CONVERSATION_REQUEST_ID
  -u CODEBUDDY_ROOT_REQUEST_ID
  -u CODEBUDDY_PROJECT_DIR
  -u CODEBUDDY_ARTIFACTS
  -u BAGGAGE
)

if (
  cd -- "$target_root"
  "${launch_env[@]}" "$cbc_path" "${native_args[@]}"
); then
  exit_code=0
else
  exit_code=$?
fi

printf 'CBC_EXIT_CODE: %s\n' "$exit_code"
exit "$exit_code"
