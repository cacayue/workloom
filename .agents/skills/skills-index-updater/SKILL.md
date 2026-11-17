---
name: skills-index-updater
description: Update `.agents/skills/CATALOG.md` by scanning repo-local `.agents/skills/**/SKILL.md`, then refreshing the skills table with deduplicated skill names.
---

# Skills Index Updater

Update the skills table in `.agents/skills/CATALOG.md` to include repo-local callable skills from `.agents/skills/**/SKILL.md`.

## Workflow

1. **List skill files**
   - `.agents/skills`: all `**/SKILL.md` files that correspond to callable repo-local skills

2. **Extract information for each skill**
   - **Skill**: use frontmatter `name:`
   - **Purpose**: use frontmatter `description:`
   - **Output**: use `Unspecified` unless the skill explicitly documents a stable output
   - **Deduplication**: merge rows by frontmatter `name:`; when one skill has multiple valid paths, list all paths in the same row instead of creating duplicate rows

3. **Update table in `.agents/skills/CATALOG.md`**
   - Columns: `Skill | Purpose | Output | Path`
   - `Path` must be a Markdown link to the skill file
   - Order: sort by `Skill` name

4. **Preservation rules**
   - Do not remove existing skills unless the file is missing
   - Keep ASCII-only edits unless source text uses non-ASCII
   - Preserve the existing thematic sections in the index
   - Generated host aliases (for example gstack flat distribution paths) should share a row with the same underlying skill name rather than becoming a second skill entry

## Usage

When asked to refresh skills index, add missing skills, or sync paths, invoke this skill.
