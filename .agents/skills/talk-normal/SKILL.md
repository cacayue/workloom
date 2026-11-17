---
name: talk-normal
description: Install or update concise bilingual response rules in the workspace AGENTS.md. Use when changing the persistent talk-normal writing style.
license: MIT
metadata:
  upstream-version: "0.6.2"
  local-revision: "2026-11-12-compact"
  homepage: https://github.com/hexiecs/talk-normal
---

# talk-normal

Install the repository's compact writing rules from `prompt.md` into the marked
block in `AGENTS.md`. Normal replies consume the installed block; they do not
require loading this installer skill.

## Install or update

From the target repository root, confirm that `AGENTS.md` is the intended target.
The installer prioritizes `.hermes.md` and `HERMES.md` when present; resolve a
different target before running it. Run the bundled `install.sh` by its actual
path, for this repository:

```bash
bash .agents/skills/talk-normal/install.sh
```

Edit `prompt.md` first, then regenerate. Verify one BEGIN/END block, exact source
content between the markers, and preservation of rules outside the block.
Repeated installation must not duplicate rules; the upstream installer may add
a blank separator. Use `--uninstall` only when removal is requested.

## Local adaptation

Upstream source: https://github.com/hexiecs/talk-normal, version 0.6.2.
The local 2026-11-12 revision compresses examples into five rules and adds the
ban on flattery and on padding.
Upstream benchmark percentages describe the upstream prompt, not this local
variant.
When updating the vendor source, retain or explicitly review this local patch,
then regenerate and validate through the repository's Skill lifecycle.
