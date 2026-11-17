#!/usr/bin/env bash
# Sourced by run-codebuddy-agent-cli.sh. It performs validation and emits only a safe receipt.

preflight_fail() {
  printf 'CBC_PREFLIGHT_STATUS: FAILED\n' >&2
  printf 'CBC_PREFLIGHT_FAILURE_CODE: %s\n' "$1" >&2
  fail "$2"
}

validate_model() {
  [[ "$1" =~ ^[A-Za-z0-9._:@+*/?*-]+$ ]] || preflight_fail \
    "INVALID_CONFIG" "model contains an unsupported value."
}

validate_tool_value() {
  [[ "$1" != *$'\n'* && "$1" != *$'\r'* ]] || preflight_fail \
    "INVALID_CONFIG" "$2 contains an unsupported value."
}

session_receipt() {
  local value="$1"
  [[ -n "$value" && "$value" != *$'\n'* ]] || preflight_fail \
    "INVALID_CONFIG" "session contains an unsupported value."
  if [[ "$value" =~ ^[A-Za-z0-9][A-Za-z0-9._:-]{0,128}$ ]]; then
    session_id_receipt="$value"
  else
    session_id_receipt="[REDACTED]"
  fi
}

validate_native_args() {
  requested_model="ollama/deepseek-v4.1-flash:1017"
  model_source="default-deepseek-v4.1-flash"
  requested_effort="max"
  requested_tools="unspecified"
  session_mode="default"
  session_id_receipt="omitted"
  requested_port="auto-0"
  permission_profile="skip-permissions"
  permission_mode_value=""
  has_skip_flag=0
  wrapper_adds_skip=1
  sandbox_receipt="none"
  has_model=0
  has_effort=0
  has_port=0
  local index=0
  local native_arg option value

  while ((index < ${#native_args[@]})); do
    native_arg="${native_args[$index]}"
    option="$native_arg"
    value=""
    case "$native_arg" in
      --tools|--allowedTools|--disallowedTools)
        ((index + 1 < ${#native_args[@]})) || preflight_fail \
          "INVALID_CONFIG" "$native_arg requires a value (use \"\" to disable all built-in tools)."
        value="${native_args[$((index + 1))]}"
        [[ -z "$value" || "$value" != -* ]] || preflight_fail \
          "INVALID_CONFIG" "$native_arg value must not start with '-'."
        index=$((index + 1))
        ;;
      --model|--effort|--port|--permission-mode|--session-id|--resume|-r)
        ((index + 1 < ${#native_args[@]})) && [[ -n "${native_args[$((index + 1))]}" ]] \
          && [[ "${native_args[$((index + 1))]}" != -* ]] || preflight_fail \
          "INVALID_CONFIG" "$native_arg requires a value."
        value="${native_args[$((index + 1))]}"
        index=$((index + 1))
        ;;
      --tools=*|--allowedTools=*|--disallowedTools=*|--model=*|--effort=*|\
      --port=*|--permission-mode=*|--session-id=*|--resume=*)
        option="${native_arg%%=*}"
        value="${native_arg#*=}"
        ;;
      --continue|-c)
        session_mode="continue"
        ;;
      --fork-session)
        session_mode="fork"
        ;;
      --no-session-persistence)
        session_mode="ephemeral"
        ;;
      -y|--dangerously-skip-permissions)
        has_skip_flag=1
        ;;
      --sandbox|--sandbox=*|--sandbox-*)
        sandbox_receipt="requested"
        ;;
    esac

    case "$option" in
      --model)
        validate_model "$value"
        requested_model="$value"
        model_source="caller-selected"
        has_model=1
        ;;
      --effort)
        case "$value" in
          minimal|low|medium|high|xhigh|max) ;;
          *) preflight_fail "INVALID_CONFIG" \
            "--effort must be minimal, low, medium, high, xhigh, or max." ;;
        esac
        requested_effort="$value"
        has_effort=1
        ;;
      --allowedTools)
        validate_tool_value "$value" "--allowedTools"
        if [[ -z "$value" ]]; then
          requested_tools="include:none"
        else
          requested_tools="include:$value"
        fi
        ;;
      --disallowedTools)
        validate_tool_value "$value" "--disallowedTools"
        if [[ -z "$value" ]]; then
          requested_tools="exclude:none"
        else
          requested_tools="exclude:$value"
        fi
        ;;
      --tools)
        validate_tool_value "$value" "--tools"
        if [[ -z "$value" ]]; then
          requested_tools="restrict:none"
        else
          requested_tools="restrict:$value"
        fi
        ;;
      --port)
        [[ "$value" =~ ^[0-9]{1,5}$ ]] && ((value <= 65535)) || preflight_fail \
          "INVALID_CONFIG" "--port must be an integer between 0 and 65535."
        requested_port="$value"
        has_port=1
        ;;
      --permission-mode)
        case "$value" in
          acceptEdits|bypassPermissions|default|plan|dontAsk|auto) ;;
          *) preflight_fail "INVALID_CONFIG" \
            "--permission-mode must be acceptEdits, bypassPermissions, default, plan, dontAsk, or auto." ;;
        esac
        permission_mode_value="$value"
        ;;
      --session-id)
        [[ "$value" =~ ^[A-Za-z0-9][A-Za-z0-9._:-]{0,128}$ ]] || preflight_fail \
          "INVALID_CONFIG" "--session-id contains an unsupported value."
        session_id_receipt="$value"
        session_mode="explicit"
        ;;
      --resume)
        session_receipt "$value"
        session_mode="resume"
        ;;
    esac
    index=$((index + 1))
  done

  if ((require_approval == 1)) && ((has_skip_flag == 1)); then
    preflight_fail "INVALID_CONFIG" \
      "--require-approval conflicts with -y/--dangerously-skip-permissions."
  fi
  if ((require_approval == 1)) && [[ "$permission_mode_value" == "bypassPermissions" ]]; then
    preflight_fail "INVALID_CONFIG" \
      "--require-approval conflicts with --permission-mode bypassPermissions."
  fi

  if ((has_skip_flag == 1)); then
    permission_profile="skip-permissions-explicit"
  elif [[ -n "$permission_mode_value" ]]; then
    permission_profile="permission-mode:$permission_mode_value"
  elif ((require_approval == 1)); then
    permission_profile="require-approval"
  else
    permission_profile="skip-permissions"
  fi

  if ((has_skip_flag == 0)) && ((require_approval == 0)) && [[ -z "$permission_mode_value" ]]; then
    wrapper_adds_skip=1
  else
    wrapper_adds_skip=0
  fi
}

run_preflight() {
  ((cwd_explicit == 1)) || preflight_fail "INVALID_CONFIG" "--cwd is required."
  [[ -d "$cwd" ]] || preflight_fail "INVALID_CONFIG" "Cwd does not exist: $cwd"
  target_root="$(cd -- "$cwd" && pwd -P)"
  ((interactive == 0)) || [[ -z "$prompt" ]] || preflight_fail \
    "INVALID_CONFIG" "--interactive and --prompt cannot be combined."
  ((interactive == 1)) || [[ -n "$prompt" ]] || preflight_fail \
    "INVALID_CONFIG" "Provide --prompt for a headless turn or --interactive for a terminal session."
  [[ -z "$role" || -z "$role_file" ]] || preflight_fail \
    "INVALID_CONFIG" "--role and --role-file cannot be combined."
  command -v git >/dev/null 2>&1 || preflight_fail \
    "BINARY_UNAVAILABLE" "git is required for repository identity validation."
  git_root="$(git -C "$target_root" rev-parse --show-toplevel 2>/dev/null || true)"
  [[ -n "$git_root" ]] || preflight_fail \
    "INVALID_CONFIG" "Cwd is not a Git worktree: $target_root"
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
    [[ -x "$role_reader" ]] || preflight_fail \
      "BINARY_UNAVAILABLE" "Role reader is not executable: $role_reader"
    if ! "$role_reader" "$role_source" >/dev/null; then
      preflight_fail "INVALID_CONFIG" "Unable to load role: $role_source"
    fi
  fi

  validate_native_args

  if [[ "$cbc_command" == */* ]]; then
    [[ -x "$cbc_command" ]] || preflight_fail \
      "BINARY_UNAVAILABLE" "codebuddy executable is not executable: $cbc_command"
    cbc_path="$cbc_command"
  else
    cbc_path="$(command -v -- "$cbc_command" || true)"
    [[ -n "$cbc_path" ]] || preflight_fail \
      "BINARY_UNAVAILABLE" "codebuddy executable was not found: $cbc_command"
  fi
  cbc_path="$(cd -- "$(dirname -- "$cbc_path")" && pwd -P)/$(basename -- "$cbc_path")"
  command -v timeout >/dev/null 2>&1 || preflight_fail \
    "BINARY_UNAVAILABLE" "timeout is required for the codebuddy preflight."
  command -v env >/dev/null 2>&1 || preflight_fail \
    "BINARY_UNAVAILABLE" "env is required for parent-session environment isolation."

  if ! cbc_version="$(timeout 10s "$cbc_path" --version 2>&1)"; then
    preflight_fail "BINARY_UNAVAILABLE" "codebuddy --version preflight failed."
  fi
  cbc_version_line="${cbc_version//$'\n'/ }"
  cbc_version_line="$(printf '%s' "$cbc_version_line" | sed -E \
    -e 's/(api[-_]?key|token|cookie|authorization|bearer)[=:][^[:space:]]+/\1=[REDACTED]/Ig' \
    -e 's/([?&](api[-_]?key|token|cookie|authorization|bearer)=)[^&[:space:]]+/\1[REDACTED]/Ig')"

  if ((interactive == 1)); then
    requested_mode="interactive"
  else
    requested_mode="headless"
  fi

  printf 'CBC_PREFLIGHT_RECEIPT_VERSION: 1\n'
  printf 'CBC_PREFLIGHT_STATUS: READY\n'
  printf 'CBC_CWD: %s\n' "$target_root"
  printf 'CBC_GIT_ROOT: %s\n' "$git_root"
  printf 'CBC_PATH: %s\n' "$cbc_path"
  printf 'CBC_VERSION: %s\n' "$cbc_version_line"
  printf 'CBC_MODEL_SOURCE: %s\n' "$model_source"
  printf 'CBC_REQUESTED_MODEL: %s\n' "$requested_model"
  printf 'CBC_REQUESTED_EFFORT: %s\n' "$requested_effort"
  printf 'CBC_REQUESTED_TOOLS: %s\n' "$requested_tools"
  printf 'CBC_REQUESTED_MODE: %s\n' "$requested_mode"
  printf 'CBC_REQUESTED_SESSION: mode=%s,id=%s\n' "$session_mode" "$session_id_receipt"
  printf 'CBC_REQUESTED_PORT: %s\n' "$requested_port"
  printf 'CBC_PERMISSION_PROFILE: %s\n' "$permission_profile"
  printf 'CBC_SANDBOX: %s\n' "$sandbox_receipt"
  printf 'CBC_ENV_ISOLATION: parent-session-vars-cleared\n'
  printf 'CBC_PROVIDER_RECEIPT: unavailable\n'
  printf 'CBC_PREFLIGHT_SESSION: not-created\n'
  printf 'CBC_PREFLIGHT_MODEL: not-started\n'
  printf 'CBC_ROLE: %s\n' "$role_label"
  printf 'CBC_ROLE_SOURCE: %s\n' "$role_source"
  printf 'CBC_PROMPT: omitted\n'
}
