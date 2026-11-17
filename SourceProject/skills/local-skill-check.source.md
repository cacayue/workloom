---
name: local-skill-check
description: Normalize a candidate skill id and check if it exists in local allowlist file. No scanning. Non-blocking for built-in/remote skills.
tools: ['Read', 'Grep']
---

# local-skill-check

## Inputs

- candidate_skill_id: string

## Canonical allowlist file

- .agents/policies/local-skill-allowlist.txt

## Logic (must follow)

1. Normalize:
   - norm = candidate*skill_id with all `*`replaced by`-`
2. Check local allowlist:
   - local = exact line match of norm in allowlist file
3. Output (must print, concise):
   - `[SKILL_RAW] ...`
   - `[SKILL_NORM] ...`
   - `[LOCAL_MATCH] true/false`
   - `[SKILL_SOURCE] local|external`
4. Rules:
   - If allowlist file missing: treat as external and warn `[WARN] allowlist missing`
   - Never hard-block purely because not local (external is allowed)
