---
name: skills-index-updater
description: Keep the Workloom skill catalog and source index consistent with the project skill files.
---

# Update the Workloom skill indexes

1. Run `pnpm skills:check --write-catalog` to rebuild [CATALOG](../../CATALOG.md) from the active skill files.
2. Update affected routes in [SKILLS_INDEX](../../SKILLS_INDEX.md). Record pinned external sources and licenses in [sources.json](../../sources.json).
3. Run `pnpm skills:check`. Check host discovery in a fresh session only when activation matters.
