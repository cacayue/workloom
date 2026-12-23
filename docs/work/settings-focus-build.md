---
milestone: M1.10
feature: foundation
status: done
ref: https://github.com/cacayue/workloom/issues/472
---

# 设置五区简化与服务商按需启用

## 验收标准

- [x] 按[计划](../plans/2026-12-22-settings-focus/PLAN.md)从工作台验证五区、搜索、双主题、异常恢复及常驻状态文字减少至少 80%。
- [x] 空配置只开 Codex；开启 Pi 后新会话可选、关闭后不可选。重启后从新 Host 和干净客户端核对；保留旧多实例及显式关闭。

## 执行步骤（Tasks）

- [x] 按计划先接 Host 发现和持久化，再接签字版 UI 和新会话选择器，同批撤旧并更新指南。
- [x] 执行根检查、设置重启旅程与偏离核对，实机和人工结果分列。

## 验收证据
2026-12-22：[v1 签字](settings-focus-story.md)。候选基于 4dfeb874，宿主分支 t3/eef82e52 的本地差量；以下为实施自验。

### 常驻状态文字

同一隔离 HOME（.local/focus/home），空配置、空项目、Codex 未认证，深色 1440×900。以打开分区后未手动展开的默认内容为准，每个状态文案计一次；计入重复、空态和认证提示，不计操作、控件值及风险说明。原版与候选截图在本树 .local/focus/before{0..4}.png、dark1440{0..4}.png，逐页文本 before、matrix2。

| 区域 | 原版清单 | 候选清单 |
|---|---|---|
| 通用 | 当前语言 1 | 0 |
| 服务商 | 版本 2、检测失败 2、未认证说明 1、模型计数行 1、无匹配 1 | 未认证 1 |
| 工作区 | 分组计数 2、空态 1 | 空态 1 |
| 快捷键 | 0 | 0 |
| 系统与存储 | 地址与连接状态 2、注册及四种健康计数 5、配置状态及说明、路径、版本 4、五项路径与大小或缺失 10 | 0 |

合计 32 → 2，减少 93.75%。该样本不代表已登录且有项目时的数量。

### 隔离实测与未决

- 原入口 Ctrl+,；搜索 Pi 不启用，切换后写盘。重启 Host、干净 Chrome 同目录读回开启，再关闭，Host disabled、磁盘 false。Pi CLI 在隔离 HOME 返回 warning、0 模型，无法证明就绪后新会话可选及关闭前后的选择器变化。需提供隔离的可用模型环境复验；未验在途任务与旧线程。见 .local/focus/pi-on、pi-off、off.json。
- .local/focus/recovery：双 Codex 原 ID、名称、路径、显式关闭及第二实例收藏和隐藏保留。Pi 错误路径 error，清空后恢复 warning；连写关开关后仍 disabled。损坏原文重读仍有诊断，写入 409，修复重读清零。未实测覆盖备份、既有凭据归属、清理占用和脏工作树。
- .local/focus/archive：搜索已归档项目，改名与覆写两组 disabled。双主题 1440×900、400×900 五区共 20 组，首次 axe 报标题跳级、快捷键滚动区焦点；修正后均无违规或弹窗横向溢出。快捷键搜索调整后另验 Ctrl+Shift+E、PageDown、Esc，见 key。Story 八场景 32 组见 .local/ui-inspect/run-83bLt7。旧 Story 的 ⌘B 固定断言与 Linux Ctrl+B 冲突，待测试授权。
- .local/focus/electron-debug：解包版因 chrome-sandbox 权限不符中止。桌面维护者需在支持沙箱的环境验证导入冲突；Web 导出不能代替。保留首次失败记录 fast、fast2、check、matrix。
- v1 后差异：主题和发送沿用分段控件；模型摘要优先实例默认与收藏，保留自定义模型；Web 导出、桌面导入，项目保留归档与恢复。交用户复核，不视为新签字。独立验收仍待安排。
- 根检查：pnpm run check 全部六项通过，pnpm test 39 文件 344 项通过。见 .local/focus/final-check、final-test。

### S · Settings Focus v1 · verifying
复验 .local/settings-live/answer.html。偏离：仅修正中英文筛选分区提示、读屏名和空态，不改变点击定位与开关分离。隔离 Host + 干净 Chrome，1440/400 双主题五区，S-ledger 搜索、双 Codex 关闭状态保留，Pi 选择不启用，手动启用后同目录换进程读回 true，再关写盘 false（on/off.json、host、restart）。错误路径清空成功，仍无可用 Pi；全关时新会话为选择服务商。/model 和设置 Esc 还焦，保留起草光标 3。窄窗 Ctrl+B 浮层内 Ctrl+, 未开设置（keys.log），Esc 后再开、定位 Ctrl+Shift+E、PageDown 187、Esc 成功（keys2.log）。Linux 不代验 macOS。沿用原空样本 32→2；多实例有项目缺同数据原版，不计达标，模型可用性、真实账号和安装版仍待验。
tokens:check、check:fast、storybook:build 通过；settings-page.stories-BZqEewf7.js，ui:inspect 三项双主题双宽见 inspect/run-qo64h0。S 开发自验至此，增量另归 B3。

### S 复核 · 1 个项目、4 个关闭实例

2026-12-22：以 #473 合入前的桌面源码 4dfeb874 和当前工作树的桌面源码（6d76e677 加本地差量）分别连接同一隔离开发 Host。使用 S-ledger 和相同设置副本，Codex、Pi、Antigravity、Codex Ledger 全部关闭。每版新开 Chrome 会话，简体中文、Loom Vellum、1440×900，从 Ctrl+, 依次进入五区。整页计数，包括滚动范围内的默认内容，不展开详情。操作、控件值、普通标签和风险提示不计；重复出现逐条计。两版都保留的环境变量接管行各计一条。

| 分区 | 原版 → 当前 | 原版状态文案明细 |
|---|---:|---|
| 通用 | 1 → 0 | 当前语言 |
| 提供方 / 服务商 | 7 → 0 | 已禁用 5 处、模型计数、无匹配 |
| 工作区 | 6 → 0 | 分组计数 2、目录路径 2、分支、无关联工作树 |
| 快捷键 | 0 → 0 | 无 |
| 系统与存储 | 22 → 1 | 连接 2、注册与健康计数 5、配置状态和说明及路径和版本 4、五项路径与大小或缺失 10、环境接管 1 |

合计 36 → 1，减少 35/36（97.2%），该样本达到 80% 目标。与原空配置样本分开，无法推断登录后可用模型的数量和呈现。截图与整页文本在 `.local/ux-serial/settings-pair/{old,new}{0..4}.{png,txt}`，最终 log 显示两版均使用 Inter 和 JetBrains Mono。最初缺少历史 tsconfig.base.json，补齐后独立临时目录的字体请求受 Vite 目录限制，首次记录保留在 first-vite.log 和 font-fallback/。最终在工作树的本地资料目录复放同版桌面资源。开关另查 .local/settings-live/on.log 和 off.log：Pi 选择后仍关闭，手动开启，重启后读回开启，再关闭，Esc 返回光标偏移 3。真实模型可选性、桌面导入和安装版仍待验。

### 2026-12-23 · 集中实机验收 · PARTIAL

[安装版证据与恢复条件](../../artifacts/issue-455/m110-4c79e2ec/verification.md) · 4c79e2ec，Linux a2.5，Host c7bc51fe。五区、空配置、Pi 真实任务、关闭后重启、第四实例、配置损坏恢复和真实 Web 导入通过。英文路径错误直出中文，8dc32eaf 修复后 a2.6 正式安装独立复验通过，已回装 a2.5。仍需区分空目录和未授权、在途关闭及签字偏差复核。

### 2026-12-23 · [安装版增量复验](../../artifacts/issue-455/m110-4c79e2ec/verification.md)

独立验收 PASS。五区与 Settings Focus v1 的分区、搜索、按需展开及开关语义一致，保留已签布局。复用常驻文字 32→2 与 36→1、键盘及归档实证。a2.5 补齐空目录与未认证、在途关闭；15fb68b2 修复重新启用后正文未恢复，正式 a2.7 原页自动恢复两答与草稿，17 个 Run 未新增。此前英文诊断修复仍在。六项门禁与 332 测试通过，原两条验收标准满足。A2 集中真人终审另计。
