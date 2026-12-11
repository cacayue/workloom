---
name: workloom-ui-design
description: Workloom 新页面、新面板、复杂弹窗或布局重构的 UI 设计。用真实原语和契约 fixture 生成页面级 Story，供人工签字后接线。
---

# 从状态矩阵到可签字的页面

承接 [Plan（流 1）](../../workloom-guide/flows/design-and-plan.md) 已确认的业务规格与状态矩阵。若关键操作或失败后的行为未定，先回 Plan。方向已定就直接做同构 TSX：Story 与将来的产品路由导入同一个页面组件。

1. **读真值，查复用。** 读 [DESIGN.md](../../../../ui-design/DESIGN.md) 的布局、禁区及底部 `yaml design-tokens`，界面术语与状态文案对照该设计规范、`docs/product/glossary.md` 与 `apps/desktop/src/i18n/resources.ts`。使用其生成的 `tokens.css`。运行 `pnpm guidance search "场景"`（将“场景”换成实际关键词）。使用开发态 Storybook MCP 的 `docs-list` / `docs-show` 查原语；也可直接查 [components/ui](../../../../apps/desktop/src/components/ui)。导入真实组件须按 `index.json` 的 `componentPath` 或 `@/components/ui/*`；切勿照搬 MCP 示例中的 `from 'desktop'`。
2. **按需做 0→1 探索。** 仅在方向未定时，用一次性草图区分待选方案，例如比较窄屏下的操作入口。选定后丢弃草图，不在草图上签字，不另存为长期设计源。
3. **用真实组件做 1→N 定稿候选。** 在试验分支组合现有原语；确有缺口才增加纯展示原语或 CVA 变体。遵守 C11：原语只收属性与回调，不读取业务 Store 或 API。编写页面 TSX 和同目录的页面级 `*.stories.tsx`，仅在传输边界注入经 `@workloom/contracts` 运行时校验的 fixture。覆盖默认、加载、空、失败重试和长文本，在窄屏与 [设计契约](../../../../ui-design/DESIGN.md)规定的双主题 下查看。见[页面场景与签字交接](references/page-story.md)。
4. **自检后停在 UI 人工审查签字闸门。** 从仓库根运行 `pnpm tokens:check`、`pnpm run check:fast`（含 C11–C18）和 `pnpm storybook:build && pnpm storybook:preview`。用 `pnpm ui:inspect --story <id> --snap --tree` 留存截图和可访问性树，交互观测加 `--script <file>`。在 Storybook 切换主题、视口并用 addon-a11y 的 Accessibility 面板核对各状态。交付可定位的 Story 与离线包，等待人类审阅并明确签字。**未签字就停在 UI；签字后才可在开发授权内移交 [Dev（workloom-frontend）](../workloom-frontend/SKILL.md)。**

desktop 不设自动化断言套件。Story 的 `play` 可操作、查询和等待界面，不写断言或 mock；由评审人对照画面与状态签字。

UI 阶段禁止调用或修改真实 Host 接口、访问数据库、实现业务写逻辑。不得自行批准设计，也不得未经批准更新受保护的场景或视觉基线。
