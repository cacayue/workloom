#!/usr/bin/env bash
set -euo pipefail

ROOT="${CLAUDE_PROJECT_DIR:-${CWD:-$(pwd)}}"

AGENT_SKILLS_DIR="$ROOT/.agents/skills"
AGENT_OUT_DIR="$ROOT/.agents/policies"
AGENT_OUT_TXT="$AGENT_OUT_DIR/local-skill-allowlist.txt"
AGENT_OUT_JSON="$AGENT_OUT_DIR/local-skill-allowlist.json"

mkdir -p "$AGENT_OUT_DIR"

collect_skill_names() {
  local base_dir="$1"
  [[ -d "$base_dir" ]] || return 0

  find "$base_dir" \( -path '*/node_modules/*' -o -path '*/gstack/test' -o -path '*/gstack/.*' \) -prune -o -type f -name 'SKILL.md' -print0 \
    | while IFS= read -r -d '' skill_file; do
        name="$(sed -nE 's/^[[:space:]]*name:[[:space:]]*(.+?)[[:space:]]*$/\1/p' "$skill_file" | head -n 1)"
        name="${name%\"}"
        name="${name#\"}"
        name="${name%\'}"
        name="${name#\'}"
        if [[ -z "$name" ]]; then
          name="$(sed -nE 's/^#[[:space:]]+(.+)[[:space:]]*$/\1/p' "$skill_file" | head -n 1)"
        fi
        [[ -n "$name" ]] && printf '%s\n' "$name"
      done
}

mapfile -t skills < <(
  {
    collect_skill_names "$AGENT_SKILLS_DIR"
  } | sed $'s/\r$//' | sort -u
)

printf "%s\n" "${skills[@]}" > "$AGENT_OUT_TXT"

generated_at="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
write_json() {
  local out_json="$1"
  {
    echo "{"
    echo "  \"generated_at\": \"${generated_at}\","
    echo "  \"root\": \"${ROOT}\","
    echo "  \"skills\": ["
    for i in "${!skills[@]}"; do
      s="${skills[$i]}"
      comma=","
      [[ $i -eq $((${#skills[@]}-1)) ]] && comma=""
      echo "    \"${s}\"${comma}"
    done
    echo "  ]"
    echo "}"
  } > "$out_json"
}

write_json "$AGENT_OUT_JSON"

echo "[local-skills-manifest] OK"
echo "  skills: ${#skills[@]}"
echo "  agent txt: $AGENT_OUT_TXT"
echo "  agent json:$AGENT_OUT_JSON"
