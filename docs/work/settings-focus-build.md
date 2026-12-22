---
milestone: M1.10
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/472
---

# 设置五区简化与服务商按需启用

## 验收标准

- [ ] 按[计划](../plans/2026-12-22-settings-focus/PLAN.md)从工作台验证五区、搜索、双主题、异常恢复及常驻状态文字减少至少 80%。
- [ ] 空配置只开 Codex；开启 Pi 后新会话可选、关闭后不可选。重启后从新 Host 和干净客户端核对；保留旧多实例及显式关闭。

## 执行步骤（Tasks）

- [x] 按计划先接 Host 发现和持久化，再接签字版 UI 和新会话选择器，同批撤旧并更新指南。
- [ ] 执行根检查、设置重启旅程与偏离核对，实机和人工结果分列。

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
