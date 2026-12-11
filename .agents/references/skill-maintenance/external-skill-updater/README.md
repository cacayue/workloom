---
name: external-skill-updater
description: Investigate, update, document, and verify external or vendored project skills. Use for upstream syncs and source/ref matrices; preserve project adapters and distinguish project skills from global installations.
---

# External Skill Updater

Bind repository writes to the active [Workloom Issue](../../../../docs/handbook/workflows/issue-driven-development.md). Work on the selected project skill. An update request does not authorize changes to global installations or host configuration.

For a source listed in [sources.json](../../../skills/sources.json), start with `pnpm skills:sync --source <id> --dry-run`. Add `--latest` to preview a new upstream revision. After reviewing the candidate and local adaptations, rerun without `--dry-run`, review the diff, and run `pnpm skills:check`. For an unlisted source, use the manual steps below.

1. Read the selected `SKILL.md`, local adapters, adjacent resources, and [source index](../../../skills/SKILLS_INDEX.md). Check the target worktree and its uncommitted changes.
2. Resolve the old and candidate upstream versions. If the old source is unknown, retain the current copy and record the gap. Review the candidate outside the active skill root before replacing anything.
3. Sync only the selected skill and its required resources. Preserve the invocation name, license, applicable local adaptations, and recovery reference. Do not reactivate unrelated retired skills.
4. Update [CATALOG](../../../skills/CATALOG.md) and [SKILLS_INDEX](../../../skills/SKILLS_INDEX.md) using [skills-index-updater](../../../skills/skill-maintenance/skills-index-updater/SKILL.md). Record source and revision independently of activation.
5. Check metadata, local links and affected behavior. Verify discovery in a fresh host session when activation matters. Report checks that did not run separately.

Record the version, scoped diff, actual evidence and next action on the issue. Keep upstream examples in their intended host context; do not execute installation, publishing, hooks or migrations without the relevant authorization.
