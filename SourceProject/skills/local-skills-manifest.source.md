---
name: local-skills-manifest
description: Scan repo-local `.agents/skills/**`, then generate a canonical allowlist/manifest for agents to validate and normalize local skill calls (kebab-case).
tools: ['Read', 'Write', 'Bash', 'Grep']
---

# local-skills-manifest

Generate the shared repo-local allowlist in `.agents/policies/`.

## Inputs

Resolve the repository root from `CLAUDE_PROJECT_DIR`, `CWD`, then the current directory.
Scan `.agents/skills/**/SKILL.md`.
Exclude dependency directories and gstack internal fixtures.

## Outputs

- `.agents/policies/local-skill-allowlist.txt`: sorted unique skill names.
- `.agents/policies/local-skill-allowlist.json`: names, generation time and repository root.

No host-specific policy mirrors are generated.

## Run and verify

Run `bash .agents/skills/local-skills-manifest/generate-manifest.sh` or
`pwsh .agents/skills/local-skills-manifest/generate-manifest.ps1` from the repository root.
Then run `node scripts/skills/validate-skills.cjs` to check the names and skill index.

The allowlist identifies local skills; host-provided external skills remain available.
Actual host loading is verified separately.
