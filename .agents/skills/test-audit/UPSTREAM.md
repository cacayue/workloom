# OpenClaw test-audit provenance

Adopted for [#306](https://github.com/66cafe/66cafe_development/issues/306),
parent [#303](https://github.com/66cafe/66cafe_development/issues/303), on 2026-10-15.
Upstream repository: [openclaw/openclaw](https://github.com/openclaw/openclaw).
Fixed revision: `c58d6181af08cbd56ad42466d03295145d94068b`. No floating-main updates.
Copyright (c) 2026 OpenClaw Foundation. The complete upstream MIT text is
retained byte-for-byte in [LICENSE.openclaw](LICENSE.openclaw).

## Source files

SHA-256 values below describe original downloaded bytes, before adaptation.

| Local file | Fixed upstream source | Original SHA-256 |
| --- | --- | --- |
| [SKILL.md](SKILL.md) | [.agents/skills/test-audit/SKILL.md](https://github.com/openclaw/openclaw/blob/c58d6181af08cbd56ad42466d03295145d94068b/.agents/skills/test-audit/SKILL.md) | `1390c61901a1b9ec46778901ebd24f96b201989977d7b8dea2f05b7e593ab025` |
| [CAMPAIGN.md](CAMPAIGN.md) | [.agents/skills/test-audit/CAMPAIGN.md](https://github.com/openclaw/openclaw/blob/c58d6181af08cbd56ad42466d03295145d94068b/.agents/skills/test-audit/CAMPAIGN.md) | `c844b1df2b23153b55e1ac06c128953e956d51ecd0b6b2df3f8a33009f245ef0` |
| [references/audit.md](references/audit.md) | [.agents/skills/test-audit/references/audit.md](https://github.com/openclaw/openclaw/blob/c58d6181af08cbd56ad42466d03295145d94068b/.agents/skills/test-audit/references/audit.md) | `c08a62bcf4bfad6ac76dd491e7a471af893827f0e29634e05c20d70ab0323332` |
| [LICENSE.openclaw](LICENSE.openclaw) | [LICENSE](https://github.com/openclaw/openclaw/blob/c58d6181af08cbd56ad42466d03295145d94068b/LICENSE) | `9efd316ecf1c4c60f6fd5d26433142fff2b6794d7d328e9bc6179b29bf9c82a4` |

## Controlled adaptations

- `SKILL.md`: keep original frontmatter, authoring gate, junk patterns, retention
  bar and candidate evidence. Replace upstream writing-tests/openclaw-testing
  links with the sole [Testing Standards](../../../docs2/handbook/standards/testing-standards.md)
  authority. Generalize active Vitest checkout protection to any test run;
  route independent review to the existing review standard. Add Stage 0 stop,
  ordered stage authorization and provenance links.
- `CAMPAIGN.md`: retain stages 1–8, R/F/C/D, independent layer review, keeper-first
  cutover, preservation review, per-restored-contract Mutation with byte restore,
  and defect control/candidate proof. Keep all seven original explicit Done
  criteria; make the upstream Stage 8 handoff condition explicit. Replace
  Telegram paths/inventory assumptions with scoped 66Cafe owners; retain labeled
  historical examples. Parameter tables include xUnit. Add exact Stage 1 entry
  and Stage 4→5 Human approval; historical #304 cannot bypass earlier stages.
- `CAMPAIGN.md`: replace fixed main/one-PR/automatic merge/deletion assumptions
  with approved base, GitLab MR scope, contract reconciliation and current Git
  authority. Replace broad PR CI test assumptions with current local evidence
  and required gates. Only update existing applicable line caps; avoid duplicate
  AGENTS policy. Product defect work requires its separately authorized task.
- `references/audit.md`: preserve junk/retention/candidate rules. Replace upstream
  proof/check-changed/autoreview paths with Testing Standards, scoped AGENTS,
  existing command sources and the review standard. Record Stage 0 NOT_RUN and
  Jev exclusion; use approved base and GitLab MR terminology.
- Discovery uses the existing `.agents/skills/**/SKILL.md` route, generated
  allowlists and `.claude/skills/SKILLS_INDEX.md`; root AGENTS needs no duplicate
  entry. Static index coverage does not prove automatic host loading or behavior.

## Method refinement — #312 (2026-10-15)

This local synthesis adds Socratic counterexample questions and Occam's
smallest-sufficient-proof selection to the existing review method. These are
local adaptations, not new upstream policy or a numerical ranking system.
The original downloaded hashes above and OpenClaw license remain unchanged.

Additional reference snapshots (read as design input; no upstream commands or
runtime dependencies adopted):

- OpenClaw `c58d6181af08cbd56ad42466d03295145d94068b`:
  [boundary and cost](https://github.com/openclaw/openclaw/blob/c58d6181af08cbd56ad42466d03295145d94068b/docs/help/testing/writing-tests.md),
  [proof and failure policy](https://github.com/openclaw/openclaw/blob/c58d6181af08cbd56ad42466d03295145d94068b/.agents/skills/openclaw-testing/SKILL.md).
- Magpie `37fec124095cc3ff91960d3f4e6fa2d010b4044b`:
  [code standards](https://github.com/yetone/magpie/blob/37fec124095cc3ff91960d3f4e6fa2d010b4044b/docs/code-standards.md),
  [current runtime ownership](https://github.com/yetone/magpie/blob/37fec124095cc3ff91960d3f4e6fa2d010b4044b/AGENTS.md).

Adapted ideas: intended behavioral failure on a reverted/broken implementation;
current caller-path proof; isolated discriminating fixtures; measured cost and
failure diagnosis. The local method separates value, assertion adequacy and
execution evidence in existing records. It preserves unique parameter cases,
rejects deletion quotas and leaves stage authorization, runners, required gates
and budgets with 66Cafe Testing Standards. No Magpie source text is vendored.

## Upgrade and review

A future update requires a scoped task: select one fixed upstream revision,
review all three documents and its license, compare against these original
hashes, reapply only still-required adapters, and validate lifecycle indexes,
links, core rules and all stage gates. Preserve current Testing Standards and
Human authorization. Record new provenance; never auto-sync floating main.
