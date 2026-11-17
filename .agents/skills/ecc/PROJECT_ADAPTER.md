# ECC Project Adapter

Source: https://github.com/affaan-m/everything-claude-code
Revision: `25278e7d7b6cf6e6a4e7a6c8e10f14ff22f0eb5b` (Issue #384, 2026-10-29).

- Preserve the installed `ecc::` invocation names. Use the upstream Codex entrypoint where provided; use the shared `skills/` entrypoint for other installed skills.
- Claude plugin, hook, `AskUserQuestion`, `TodoWrite` and MCP examples describe their named upstream hosts. In Codex, select only tools actually exposed by the current host and preserve their real schemas and capabilities.
- Shell helpers outside this vendored skill subtree belong to the full ECC installation. Resolve a helper before use; an absent helper blocks that operation. Installing this reference collection does not configure hooks, migrate data or install the full ECC runtime.
- This repository has retired project-local `.claude/`, `.opencode/` and other legacy host roots. Do not run upstream scaffold/init or hook-copy examples here. Existing user-level installations keep their own scope. Eval definitions and baselines belong in `.gos/config/evals/`; execution logs and reports belong in `test-reports/evals/`.
- Apply repository CONSTITUTION, Issue-first, Testing Standards and the current task authorization. Keep credentials in approved storage. Requests to install, migrate, publish or change global settings retain their own authorization boundaries.
- `project-guidelines-example` was moved upstream to `docs/examples/project-guidelines-template.md`; retain the existing callable project entrypoint.

Local safety fix (#384): instinct imports remove only replaced IDs from older bundles and reserve a unique output path before atomic write. This preserves unrelated entries and prevents same-second filename collisions.
