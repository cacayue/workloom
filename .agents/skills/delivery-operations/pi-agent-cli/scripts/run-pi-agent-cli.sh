#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: bash run-pi-agent-cli.sh [wrapper options] [pi options]

Wrapper options:
  --cwd <path>            Target Git worktree root (required)
  --prompt <text>         Run one non-interactive Pi turn
  --role <name>           Append a project-local built-in role
  --role-file <path>      Append a Markdown, text, or Codex TOML role
  --interactive           Start Pi's native interactive session
  --require-approval      Omit the default --approve argument
  --pi-command <path>     pi executable for testing or a custom installation
  --help                  Show this help

The target must be supplied explicitly with --cwd. Preflight always runs before
Pi and prints a sanitized receipt; raw native arguments are never printed.

Every other argument is forwarded to pi without changes. Use -- to begin an
explicit native Pi argument list when an option name overlaps with this wrapper.

Calls without native --model and --thinking options receive
--model ollama/deepseek-v4.1-flash:1017 --thinking max.
EOF
}

fail() {
  printf 'pi-agent-cli: %s\n' "$1" >&2
  exit 2
}

cwd=""
cwd_explicit=0
prompt=""
role=""
role_file=""
interactive=0
require_approval=0
pi_command="pi"
native_args=()
skill_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
role_reader="$skill_root/scripts/read-pi-role.mts"
role_prompt_file=""
source "$skill_root/scripts/pi-agent-cli-preflight.sh"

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
    --pi-command)
      (($# >= 2)) || fail "--pi-command requires a path."
      pi_command="$2"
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
  role_prompt_file="$(mktemp "${TMPDIR:-/tmp}/pi-agent-cli-role.XXXXXX")"
  chmod 600 "$role_prompt_file"
  if ! node "$role_reader" "$role_source" >"$role_prompt_file"; then
    fail "Unable to load role: $role_source"
  fi
  native_args=(--append-system-prompt "$role_prompt_file" "${native_args[@]}")
fi

if ((require_approval == 0)); then
  native_args=(--approve "${native_args[@]}")
fi
if [[ -n "$prompt" ]]; then
  native_args+=(--print "$prompt")
fi
if ((has_model == 0)); then
  native_args=(--model "$requested_model" "${native_args[@]}")
fi
if ((has_thinking == 0)); then
  native_args+=(--thinking "$requested_thinking")
fi

if (
  cd -- "$target_root"
  "$pi_path" "${native_args[@]}"
); then
  exit_code=0
else
  exit_code=$?
fi

printf 'PI_EXIT_CODE: %s\n' "$exit_code"
exit "$exit_code"
