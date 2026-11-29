---
type: dev-plan
issue: 91
milestone: Governance
track: foundation
created_at: 2026-11-29
updated_at: 2026-11-29
task_type: desktop-accessibility
status: approved
code_status: not-started
verify_status: pending-e2e
prs: []
---

# 桌面无障碍：先修复键盘路径，再守住设计底线

[所属 Issue #91](https://github.com/cacayue/workloom/issues/91) · [设计真值](../../../../ui-design/DESIGN.md) · [桌面源码](../../../../apps/desktop/src/)

本轮交付已批准的 AC1 计划。输入为 Issue 已记录的源码、oxlint、浏览器无障碍树与 320×640 重排审计；原审计基线为 `868a92f0`，当前分支已快进至 milestone/m1.3 的 `b85eb2dc`。下列数字是候选色的计算结果，交互验收仍待实施。范围不含 Host、契约和 Provider Core；4A 只运行已有测试。

## 实施子票

- #104（T1）：双主题对比度。
- #105（T2）：用键盘写消息。
- #106（T3）：侧栏、抽屉、热区与标题。
- #107（T4）：右侧面板与弹窗焦点。
- #108（T5）：运行时问答。
- #109（T6）：硬门禁与 L2–L3 指引，须待 #104–#108 全部合入。

## 1. 在新基线上修复共享色值（AC2）

[#87](https://github.com/cacayue/workloom/issues/87) 的面包屑已合入。保留顶栏现有的可编程焦点目标，后退/前进在 thread-sidebar.tsx；不再修旧标签关闭按钮。本次同步未改 tokens.css，下面的计算仍适用。

先改共享 token 与 Composer：新基线的 textarea 仍裸撤焦点环，项目与 Worktree 菜单仍用勾号表达选中。随后走一遍面包屑、侧栏导航与 Provider 往返，按实际卸载节点归还焦点。运行时问答已有选项和自定义输入分支，只给当前确需填写的输入加 required；保留选择作答、密文输入及原提交判定。

在 [tokens.css](../../../../apps/desktop/src/styles/tokens.css) 保留三档背景。下表每格为候选文字色相对于对应背景的比值；最后一列为同色 soft 徽章叠在三档背景后的最低值。按 sRGB 先合成再线性化，用 (亮侧亮度 + 0.05)/(暗侧亮度 + 0.05) 判断，未舍入值须 ≥ 4.5。状态色变更时同步 soft 的 RGB，保留透明度。

### Orca Dark

| Token | 当前 → 候选 | canvas #121214 | surface #17171A | subtle #1E1E22 | soft 最低 |
|---|---|---:|---:|---:|---:|
| --text-primary | #ECECEF（保留） | 15.87 | 15.17 | 14.09 | — |
| --text-secondary | #9E9EA8（保留） | 7.05 | 6.74 | 6.26 | — |
| --text-muted | #666670 → #9696A1 | 6.39 | 6.11 | 5.68 | — |
| --accent-sage | #4E9F76 → #65B68B | 7.68 | 7.34 | 6.82 | 5.55 |
| --accent-amber | #C88A4B（保留） | 6.41 | 6.13 | 5.69 | 4.76 |
| --accent-danger | #C85A5A → #E18080 | 6.77 | 6.47 | 6.01 | 5.00 |
| --accent-stale | #8A79C8 → #A493DC | 6.94 | 6.63 | 6.16 | 5.07 |
| --accent-blue | #4B83D8 → #79A0EA | 7.15 | 6.84 | 6.35 | 5.22 |

### T3 Light

| Token | 当前 → 候选 | canvas #F8F8F7 | surface #FFFFFF | subtle #F3F3F2 | soft 最低 |
|---|---|---:|---:|---:|---:|
| --text-primary | #18181B（保留） | 16.67 | 17.72 | 15.96 | — |
| --text-secondary | #52525B（保留） | 7.27 | 7.73 | 6.96 | — |
| --text-muted | #82828C → #64646E | 5.50 | 5.85 | 5.27 | — |
| --accent-sage | #2E7D57 → #276A49 | 6.09 | 6.47 | 5.83 | 5.07 |
| --accent-amber | #B4691E → #904E16 | 6.01 | 6.39 | 5.75 | 5.00 |
| --accent-danger | #B93838 → #AC3333 | 6.03 | 6.41 | 5.77 | 4.97 |
| --accent-stale | #6D5CAE → #6453A0 | 6.01 | 6.39 | 5.75 | 5.02 |
| --accent-blue | #3B73CC → #305FA8 | 5.94 | 6.31 | 5.68 | 4.95 |

## 2. 沿用户的键盘路径修复（AC3、AC4、AC6）

| 改动对象 | 做法与现场判据 |
|---|---|
| workbench-shell.tsx、composer.tsx | 首个键盘入口「跳至消息输入框」聚焦实际 textarea，仅在目标存在时提供。焦点环贴合输入框，与相邻背景 ≥ 3:1；不以整组高亮代替。让底栏控件换行，320×640 下不隐藏提交入口。 |
| composer.tsx | 项目、Worktree 各用 Menu.RadioGroup / RadioItem，箭头移动并读出选中态。修正 p/status、span/img 告警，保留动态播报和图标含义，不以删除语义换取 lint 通过。 |
| right-surface.tsx、providers-view.tsx、provider-detail-surface.tsx | 记录进入详情的 Provider；挂载时聚焦返回按钮，返回时在布局阶段聚焦原卡，卡已消失则聚焦列表入口。继续关闭面板应回到打开它的按钮。同样走一遍 SettingsDialog 的 Tab、Shift+Tab、Esc 和焦点归还。 |
| Threads.tsx、not-found-view.tsx | 活跃会话用 sr-only h1 表达会话标题，404 使用可见 h1；在无障碍树检查每个主视图只有一个一级标题，后续标题不跳级。 |
| sidebar-items.tsx、thread-sidebar.tsx、conversation-stream.tsx、workbench-top-bar.tsx | 按钮实际命中矩形至少 24×24 CSS px，不覆盖相邻行操作；会话操作名称包含标题。筛选触发器去除 aria-pressed，用 Menu.Separator 和单选组。窄屏展开抽屉后焦点进入抽屉、背景不可 Tab 到；Esc 关闭后归还触发器，宽屏侧栏保持非模态。 |
| runtime-request-card.tsx | 显示「请回答全部问题后提交」，必填输入带 required；验证漏填可理解，完整填写能提交。 |

## 3. 把六条规则接到现有四层入口（AC5）

1. **L1 拦截。** 在 .oxlintrc.json 仅为 apps/desktop/** 启用 jsx-a11y。对可键盘调整的 separator 只豁免对应规则与节点，保留角色、名称、方向及键盘操作。在 scripts/check-repo-conventions.mjs 增加 C14：从实际主题解析上述 token 与 soft，缺值或低于阈值报主题、色对和比值；发现无控件级替代指示的裸撤焦点环时报文件位置。scripts/workloom-guidance.mjs 将 C14 和 jsx-a11y( 路由到同一张卡。
2. **L2 定义。** 在 ui-design/DESIGN.md §2、§7 规定六项：文字对比度、键盘焦点可见且存续、原生语义与名称、可达热区、窄屏重排与跳转、表单必填与反馈；用上表及具体键盘路径说明边界。
3. **L3 指路。** 新增 .agents/skills/workloom/guidance/framework/desktop-accessibility.md；从 workloom-frontend/SKILL.md 与 references/frontend-ui.md 链入。卡片给出诊断 → 修复文件 → 最小验证步骤。
4. **L4 查证。** 卡片索引现有本地标准库中对应的键盘、菜单、焦点与对比度条目；逐条确认离线可达。缺的引用列明，不把 L2 规则再复制成另一份真值。

## 4. 验收与回退

- 每组改动运行 `pnpm run check:fast`。在隔离的临时差量中分别制造低对比度、裸撤焦点环及 JSX 语义错误，确认对应门禁拒绝，`pnpm guidance scan` 提示 `pnpm guidance retrieve desktop-accessibility`，恢复探针后再跑正例。
- 运行 `pnpm run check && pnpm test`。不新增、修改或删除测试文件；自动门禁不代替浏览器。
- 在两主题、桌面与 320×640 分别按上表用键盘走完路径，记录活动元素、无障碍名称/角色、按钮矩形、视口与页面滚动宽度。输入栏可达、无横向裁切，钻取/关闭后不落 BODY，提交反馈可读才计通过。
- 任一色对、焦点路径或窄屏操作退化时暂停对应改动，恢复该组原实现再修，不放宽阈值或扩大 lint 豁免。记录候选提交、视口、主题及失败步骤后再复验。
