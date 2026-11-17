# Reference sources

These references are a maintained, selective adaptation for this repository.
The upstream checkout is `/opt/hks/tools/skills`, pinned to commit
`d16ebe60d09a5ba2afcb7054ede9d0a10c9f6128` from `emilkowalski/skills`.

## Selected upstream mapping

| Local reference | Upstream relative path | Pinned URL |
| --- | --- | --- |
| `design-engineering.md` | `skills/emil-design-eng/SKILL.md` | [source](https://github.com/emilkowalski/skills/blob/d16ebe60d09a5ba2afcb7054ede9d0a10c9f6128/skills/emil-design-eng/SKILL.md) |
| `apple-design.md` | `skills/apple-design/SKILL.md` | [source](https://github.com/emilkowalski/skills/blob/d16ebe60d09a5ba2afcb7054ede9d0a10c9f6128/skills/apple-design/SKILL.md) |
| `mobile-native.md` | `skills/mobile-native/SKILL.md` | [source](https://github.com/emilkowalski/skills/blob/d16ebe60d09a5ba2afcb7054ede9d0a10c9f6128/skills/mobile-native/SKILL.md) |
| `animation.md` | `skills/animate/SKILL.md` and `skills/animate/RECIPES.md` | [skill](https://github.com/emilkowalski/skills/blob/d16ebe60d09a5ba2afcb7054ede9d0a10c9f6128/skills/animate/SKILL.md) · [recipes](https://github.com/emilkowalski/skills/blob/d16ebe60d09a5ba2afcb7054ede9d0a10c9f6128/skills/animate/RECIPES.md) |
| `animation-review.md` | `skills/review-animations/SKILL.md` and `skills/review-animations/STANDARDS.md` | [skill](https://github.com/emilkowalski/skills/blob/d16ebe60d09a5ba2afcb7054ede9d0a10c9f6128/skills/review-animations/SKILL.md) · [standards](https://github.com/emilkowalski/skills/blob/d16ebe60d09a5ba2afcb7054ede9d0a10c9f6128/skills/review-animations/STANDARDS.md) |

The selected upstream project is MIT licensed. The local notice is preserved at
[`../LICENSE`](../LICENSE), copied from `/opt/hks/tools/skills/LICENSE`.

## Apple sources to check

- [Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/)
  is the official design reference; consult it when a principle or behavior is
  material to a decision.
- [Motion](https://developer.apple.com/tutorials/data/design/human-interface-guidelines/motion.json)
  is the official HIG motion data endpoint. Its guidance covers purposeful,
  brief, realistic motion and allowing users to cancel or reduce motion.
- [Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility)
  is the official reference for reduced motion, contrast, text, focus, and
  assistive technology considerations.
- [WWDC 2018 session 803](https://developer.apple.com/videos/play/wwdc2018/803/)
  is the source talk for fluid interface concepts used by the upstream article.

The upstream `apple-design` document is a secondary interpretation of these
materials translated to Web APIs. It must not be described as Apple-authored,
officially certified, or a reason to apply Liquid Glass as a default style.

## Project sources and maintenance

[Evaluation](evaluation.md) and [development guidance](development-guidance.md)
are project-authored mode instructions. Both reuse the five references above;
maintain design rules in those shared references rather than copying them into modes.

Read the repository [`DESIGN.md`](../../../../../DESIGN.md), Touch
[`principles.md`](../../../../../docs2/design/touch-console/01-design-language/principles.md),
Touch [`global-interaction-motion.md`](../../../../../docs2/design/touch-console/04-motion/global-interaction-motion.md),
and the Touch [`responsive.md`](../../../../../docs2/design/touch-console/07-implementation/responsive.md)
before adapting any upstream rule. When refreshing the upstream pin, update
only these selected references and this source map, retain the MIT notice, and
run the repository `skill-govern` workflow plus the skill validators. Do not
silently refresh unrelated upstream skills or turn this map into a new gate.

## wg-skills 选择性改编

新增专项检查的来源、固定 revision、改编范围和实际许可文件见 [统一来源记录](../../../66cafe-dev/references/wg-skills-adoption.md)。原有官方与社区来源保持；上游方法不覆盖项目规范、业务合同或目标版本官方依据。
