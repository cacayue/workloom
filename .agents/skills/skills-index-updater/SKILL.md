---
name: skills-index-updater
description: Keep the Workloom skill catalog and source index consistent with the project skill files.
---

# Update the Workloom skill indexes

1. Enumerate project `SKILL.md` files in the current Git candidate under `.agents/skills/`. Include explicitly selected new files. Exclude retired files, ignored local state, dependencies, and test or evaluation copies.
2. Read `name` and `description` from frontmatter. Update [CATALOG](../CATALOG.md) by purpose. Give each skill name one row. If a name has multiple intentional entry points, list and explain each one in that row.
3. Update [SKILLS_INDEX](../SKILLS_INDEX.md) for affected task routes and source records. Keep pinned sources and licenses for retained work. Move historical sources to the reference index or cite their Git revision; do not list them as active.
4. Resolve each local link from its Markdown file. Check that every catalog entry exists and every intended project skill is covered. Host loading and behavior are separate checks; use a fresh session when testing discovery.

Workloom does not generate a local allowlist for these indexes.
