---
name: skill-creator
description: Create new skills, modify and improve existing skills, and measure skill performance. Use when users want to create a skill from scratch, edit, or optimize an existing skill, run evals to test a skill, benchmark skill performance with variance analysis, or optimize a skill's description for better triggering accuracy.
---

# Skill Creator (Workloom Edition)

## 1. Intent & Scope
Clarify before drafting:
- What concrete problem the skill solves and when it should (and should **not**) trigger.
- Expected output format, hard safety/governance red-lines, and whether objective eval cases are needed.

## 2. Three-Layer Progressive Disclosure
1. **L1 Metadata (`SKILL.md` YAML frontmatter, always loaded)**: Keep `name` + `description` concise (~50–100 words). Put **all** positive trigger cues and explicit negative/non-trigger boundaries in `description` so the host avoids under-triggering and near-miss false triggers.
2. **L2 Core Body (`SKILL.md`, loaded on trigger, target < 200 lines)**: Hold only the decision tree / core workflow, non-negotiable red-lines, and pointers to L3 resources. Avoid long reference manuals or host-specific prose.
3. **L3 Bundled Resources (loaded on demand)**:
   - `references/`: deep topic guides (include a TOC if > 300 lines).
   - `scripts/`: zero-dependency deterministic helpers (`.mts` in Workloom; never commit `node_modules/`).
   - `assets/`: reusable templates.

## 3. Evaluation & Iteration Loop
- Draft **3–5 realistic prompts** covering core positives, safety red-lines, and near-miss negatives.
- Define quantifiable scoring dimensions plus explicit **veto red-lines** (e.g., destructive commands, fabricated facts, unauthorized edits).
- Compare against a baseline in isolated contexts (prefer anonymized blind review with a heterogeneous judge for high-stakes trims), and iterate strictly on observed failure modes.
- For optional JSON eval schemas, see [references/schemas.md](references/schemas.md). (The legacy Claude CLI optimization chain is retired; do not reinstall it.)

## 4. Workloom Landing Checklist
Before landing a new or edited skill in this repository:
1. Place it under a valid theme directory in `.agents/skills/<theme>/<skill>/SKILL.md` (no symlinks, no `node_modules/`, no legacy forbidden terms).
2. If adding/removing a skill, update the theme quota in `scripts/sync-skills.mts` (`themes` Map).
3. Regenerate `.agents/skills/CATALOG.md` via `pnpm skills:check --write-catalog`, and update `.agents/skills/SKILLS_INDEX.md` plus the theme `README.md`.
4. Only register external upstream skills (with a 40-char commit SHA) in `.agents/skills/sources.json`; mark locally trimmed upstream skills `"mode": "locked"`.
5. Check `.agents/servers/decision-router/routing-graph.json` if the skill participates in automatic routing.
6. Verify `pnpm run skills:check` passes with **0 broken links** and **0 blocked project, tooling or path terms**.
