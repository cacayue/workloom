# UI 任务委派与 Diff 收口经验

- **适用范围**：T3 Code / Antigravity 多 Agent 委派执行桌面端 UI 改造（`delegate_task`）
- **现象**：子代理完成侧边栏与草稿卡片重构且通过 `pnpm run check:fast` 与生产构建，但实际页面中草稿卡内图标被撑大到 `24×24`、两个线框图标并排打架、卡片边框过重。
- **原因**：
  1. 主代理委派 Prompt 在未看渲染前硬编码了未经推演的图标组合（将分组头的虚线框泛化到草稿卡内），且未显式要求读取 `workloom-frontend` 与 `ui-design/DESIGN.md#65-桌面端组件开发与样式归属`。
  2. 子代理将多行卡片硬套进 `<Button>` 并写 `[&_svg]:size-auto`，被 CSS 优先级反杀；且仅跑静态构建，未核对真实渲染。
  3. 主代理收口时只检查 `git status --short` 就直接透传交付，未快扫关键 CSS/JSX diff。
- **有效处理**：
  1. **委派前**：UI 子任务 Prompt 只给目标、参考图与必读规范入口（`workloom-frontend` + `DESIGN.md §6.5`），避免拍脑袋指定未经视觉推演的图标叠加细节。
  2. **交付前**：主代理接收子代理结果后，必须快扫核心 TSX/CSS diff（重点查原语误用、CSS 优先级覆盖、硬描边与主题变量），再向用户汇报；若未看真实画面，显式标注「未做视觉核对」。
- **验证**：已在 `button.tsx` 降权 `[&_svg:not([class*='size-'])]:size-4`，在 `scripts/check-repo-conventions.mjs` 增加 C13 拦截 `[&_svg]:size-auto`，并沉淀 `desktop-ui-primitives-and-overrides` 指引卡。
