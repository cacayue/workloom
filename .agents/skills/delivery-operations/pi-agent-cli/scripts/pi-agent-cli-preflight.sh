#!/usr/bin/env bash
# Sourced by run-pi-agent-cli.sh. It performs validation and emits only a safe receipt.

preflight_fail() {
  printf 'PI_PREFLIGHT_STATUS: FAILED\n' >&2
  printf 'PI_PREFLIGHT_FAILURE_CODE: %s\n' "$1" >&2
  fail "$2"
}

validate_model() {
  [[ "$1" =~ ^[A-Za-z0-9._:@+*/?*-]+$ ]] || preflight_fail "INVALID_CONFIG" "model contains an unsupported value."
}

session_receipt() {
  local value="$1"
  local basename_value="$(basename -- "$value")"
  [[ -n "$value" && "$value" != *$'\n'* ]] || preflight_fail "INVALID_CONFIG" "session contains an unsupported value."
  if [[ "$value" =~ ^[A-Za-z0-9][A-Za-z0-9._-]{0,128}$ ]]; then
    session_id_receipt="$value"
  elif [[ "$basename_value" =~ ^[A-Za-z0-9._-]+$ ]]; then
    session_id_receipt="$basename_value"
  else
    session_id_receipt="[REDACTED]"
  fi
}

validate_native_args() {
  requested_provider="omitted"
  requested_model="ollama/deepseek-v4.1-flash:1017"
  requested_thinking="max"
  requested_tools="unspecified"
  model_source="default-deepseek-flash"
  session_mode="default"
  session_id_receipt="omitted"
  session_dir_receipt="omitted"
  has_model=0
  has_thinking=0
  local index=0
  local native_arg option value

  while ((index < ${#native_args[@]})); do
    native_arg="${native_args[$index]}"
    option="$native_arg"
    value=""
    case "$native_arg" in
      --model|--provider|--thinking|--effort|--tools|-t|--exclude-tools|-xt|--session|--session-id|--session-dir)
        ((index + 1 < ${#native_args[@]})) || preflight_fail "INVALID_CONFIG" "$native_arg requires a value."
        value="${native_args[$((index + 1))]}"
        index=$((index + 1))
        ;;
      --model=*|--provider=*|--thinking=*|--effort=*|--tools=*|--exclude-tools=*|\
      --session=*|--session-id=*|--session-dir=*)
        option="${native_arg%%=*}"
        value="${native_arg#*=}"
        ;;
      --no-tools|-nt)
        requested_tools="none"
        ;;
      --no-session)
        session_mode="ephemeral"
        ;;
      --continue|--resume|-c|-r)
        session_mode="continue"
        ;;
    esac

    case "$option" in
      --model|-m)
        validate_model "$value"
        requested_model="$value"
        model_source="caller-selected"
        has_model=1
        ;;
      --provider)
        [[ "$value" =~ ^[A-Za-z0-9._:-]+$ ]] || preflight_fail \
          "INVALID_CONFIG" "--provider contains an unsupported value."
        requested_provider="$value"
        ;;
      --thinking|--effort)
        case "$value" in
          off|minimal|low|medium|high|xhigh|max) ;;
          *) preflight_fail "INVALID_CONFIG" "thinking must be off, minimal, low, medium, high, xhigh, or max." ;;
        esac
        requested_thinking="$value"
        has_thinking=1
        ;;
      --tools|-t|--exclude-tools|-xt)
        [[ "$value" =~ ^[A-Za-z0-9_.,:-]+$ ]] || preflight_fail \
          "INVALID_CONFIG" "$option contains an unsupported value."
        if [[ "$option" == --exclude-tools || "$option" == -xt ]]; then
          requested_tools="exclude:$value"
        else
          requested_tools="include:$value"
        fi
        ;;
      --session)
        session_receipt "$value"
        session_mode="explicit"
        ;;
      --session-id)
        [[ "$value" =~ ^[A-Za-z0-9][A-Za-z0-9._-]{0,128}$ ]] || preflight_fail \
          "INVALID_CONFIG" "--session-id contains an unsupported value."
        session_id_receipt="$value"
        session_mode="explicit"
        ;;
      --session-dir)
        local session_dir_name="$(basename -- "$value")"
        [[ -n "$value" && "$value" != *$'\n'* ]] || preflight_fail \
          "INVALID_CONFIG" "--session-dir contains an unsupported value."
        if [[ "$session_dir_name" =~ ^[A-Za-z0-9._-]+$ ]]; then
          session_dir_receipt="$session_dir_name"
        else
          session_dir_receipt="[REDACTED]"
        fi
        session_mode="explicit"
        ;;
    esac
    index=$((index + 1))
  done
}

run_preflight() {
  ((cwd_explicit == 1)) || preflight_fail "INVALID_CONFIG" "--cwd is required."
  [[ -d "$cwd" ]] || preflight_fail "INVALID_CONFIG" "Cwd does not exist: $cwd"
  target_root="$(cd -- "$cwd" && pwd -P)"
  ((interactive == 0)) || [[ -z "$prompt" ]] || preflight_fail \
    "INVALID_CONFIG" "--interactive and --prompt cannot be combined."
  [[ -z "$role" || -z "$role_file" ]] || preflight_fail \
    "INVALID_CONFIG" "--role and --role-file cannot be combined."
  command -v git >/dev/null 2>&1 || preflight_fail \
    "BINARY_UNAVAILABLE" "git is required for repository identity validation."
  git_root="$(git -C "$target_root" rev-parse --show-toplevel 2>/dev/null || true)"
  [[ -n "$git_root" ]] || preflight_fail "INVALID_CONFIG" "Cwd is not a Git worktree: $target_root"
  git_root="$(cd -- "$git_root" && pwd -P)"
  [[ "$git_root" == "$target_root" ]] || preflight_fail \
    "REPOSITORY_IDENTITY_MISMATCH" "Cwd must be the Git worktree root: $target_root"

  role_label="none"
  role_source="none"
  if [[ -n "$role" ]]; then
    [[ "$role" =~ ^[a-z0-9][a-z0-9-]*$ ]] || preflight_fail \
      "INVALID_CONFIG" "Invalid role name: $role"
    role_source=""
    for role_extension in md toml; do
      role_candidate="$skill_root/roles/$role.$role_extension"
      if [[ -f "$role_candidate" && -r "$role_candidate" ]]; then
        [[ -z "$role_source" ]] || preflight_fail \
          "INVALID_CONFIG" "Ambiguous built-in role: $role"
        role_source="$role_candidate"
      fi
    done
    [[ -n "$role_source" ]] || preflight_fail \
      "INVALID_CONFIG" "Unknown built-in role: $role"
    role_label="$role"
  elif [[ -n "$role_file" ]]; then
    if [[ "$role_file" == /* ]]; then
      role_source="$role_file"
    else
      role_source="$target_root/$role_file"
    fi
    [[ -f "$role_source" && -r "$role_source" ]] || preflight_fail \
      "INVALID_CONFIG" "Role file is not readable: $role_source"
    role_source="$(cd -- "$(dirname -- "$role_source")" && pwd -P)/$(basename -- "$role_source")"
    role_label="custom"
  fi

  if [[ "$role_label" != "none" ]]; then
    [[ -r "$role_reader" ]] || preflight_fail \
      "BINARY_UNAVAILABLE" "Role reader is not readable: $role_reader"
    if ! node "$role_reader" "$role_source" >/dev/null; then
      preflight_fail "INVALID_CONFIG" "Unable to load role: $role_source"
    fi
  fi

  validate_native_args

  if [[ "$pi_command" == */* ]]; then
    [[ -x "$pi_command" ]] || preflight_fail \
      "BINARY_UNAVAILABLE" "pi executable is not executable: $pi_command"
    pi_path="$pi_command"
  else
    pi_path="$(command -v -- "$pi_command" || true)"
    [[ -n "$pi_path" ]] || preflight_fail \
      "BINARY_UNAVAILABLE" "pi executable was not found: $pi_command"
  fi
  pi_path="$(cd -- "$(dirname -- "$pi_path")" && pwd -P)/$(basename -- "$pi_path")"
  command -v timeout >/dev/null 2>&1 || preflight_fail \
    "BINARY_UNAVAILABLE" "timeout is required for Pi preflight."

  if ! pi_version="$(timeout 5s "$pi_path" --version 2>&1)"; then
    preflight_fail "BINARY_UNAVAILABLE" "pi --version preflight failed."
  fi
  # Pi 0.85.1 --help creates auth/model-cache files before printing help.
  # --version remains the bounded metadata probe for this preflight.
  pi_version_line="${pi_version//$'\n'/ }"
  pi_version_line="$(printf '%s' "$pi_version_line" | sed -E \
    -e 's/(api[-_]?key|token|cookie|authorization|bearer)[=:][^[:space:]]+/\1=[REDACTED]/Ig' \
    -e 's/([?&](api[-_]?key|token|cookie|authorization|bearer)=)[^&[:space:]]+/\1[REDACTED]/Ig')"
  printf 'PI_PREFLIGHT_RECEIPT_VERSION: 1\n'
  printf 'PI_PREFLIGHT_STATUS: READY\n'
  printf 'PI_CWD: %s\n' "$target_root"
  printf 'PI_GIT_ROOT: %s\n' "$git_root"
  printf 'PI_PATH: %s\n' "$pi_path"
  printf 'PI_VERSION: %s\n' "$pi_version_line"
  printf 'PI_MODEL_SOURCE: %s\n' "$model_source"
  printf 'PI_REQUESTED_PROVIDER: %s\n' "$requested_provider"
  printf 'PI_REQUESTED_MODEL: %s\n' "$requested_model"
  printf 'PI_REQUESTED_THINKING: %s\n' "$requested_thinking"
  printf 'PI_REQUESTED_EFFORT: %s\n' "$requested_thinking"
  printf 'PI_REQUESTED_TOOLS: %s\n' "$requested_tools"
  printf 'PI_REQUESTED_SESSION: mode=%s,id=%s,dir=%s\n' \
    "$session_mode" "$session_id_receipt" "$session_dir_receipt"
  printf 'PI_PROVIDER_RECEIPT: unavailable\n'
  printf 'PI_PREFLIGHT_SESSION: not-created\n'
  printf 'PI_PREFLIGHT_MODEL: not-started\n'
  printf 'PI_ROLE: %s\n' "$role_label"
  printf 'PI_ROLE_SOURCE: %s\n' "$role_source"
  if [[ "$role_label" == "none" ]]; then
    printf 'PI_ROLE_FIELDS_CONSUMED: none\n'
    printf 'PI_ROLE_FIELDS_METADATA: none\n'
  else
    printf 'PI_ROLE_FIELDS_CONSUMED: developer_instructions\n'
    printf 'PI_ROLE_FIELDS_METADATA: name,description,model,model_reasoning_effort,sandbox_mode,mcp\n'
  fi
  printf 'PI_PROMPT: omitted\n'
}
