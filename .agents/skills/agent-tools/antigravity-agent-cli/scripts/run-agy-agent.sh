#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: bash run-agy-agent.sh [wrapper options] [agy options]

Wrapper options:
  --cwd <path>            Target worktree (default: current directory)
  --require-approval      Omit the default --dangerously-skip-permissions
  --agy-command <path>    agy executable for testing or a custom installation
  --help                  Show this help

Every other argument is forwarded to agy without changes. Use -- to begin an
explicit native agy argument list when an option name overlaps with this wrapper.
EOF
}

fail() {
  printf 'antigravity-agent-cli: %s\n' "$1" >&2
  exit 2
}

cwd="$PWD"
require_approval=0
agy_command="agy"
native_args=()

while (($#)); do
  case "$1" in
    --cwd)
      (($# >= 2)) || fail "--cwd requires a path."
      cwd="$2"
      shift 2
      ;;
    --require-approval)
      require_approval=1
      shift
      ;;
    --agy-command)
      (($# >= 2)) || fail "--agy-command requires a path."
      agy_command="$2"
      shift 2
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

[[ -d "$cwd" ]] || fail "Cwd does not exist: $cwd"
target_root="$(cd -- "$cwd" && pwd -P)"

if [[ "$agy_command" == */* ]]; then
  [[ -x "$agy_command" ]] || fail "agy executable is not executable: $agy_command"
  agy_path="$agy_command"
else
  agy_path="$(command -v -- "$agy_command" || true)"
  [[ -n "$agy_path" ]] || fail "agy executable was not found: $agy_command"
fi

if ((require_approval == 0)); then
  native_args=(--dangerously-skip-permissions "${native_args[@]}")
fi

printf 'AGY_CWD: %s\n' "$target_root"
printf 'AGY_ARGS:'
printf ' %q' "${native_args[@]}"
printf '\n'

if (
  cd -- "$target_root"
  "$agy_path" "${native_args[@]}"
); then
  exit_code=0
else
  exit_code=$?
fi

printf 'AGY_EXIT_CODE: %s\n' "$exit_code"
exit "$exit_code"
