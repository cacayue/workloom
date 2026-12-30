---
milestone: M1.11
feature: foundation
status: done
ref: https://github.com/cacayue/workloom/issues/808
---

# 项目设置与默认值恢复

## 验收标准

- [x] 工作区 → 项目设置，项目名、状态及全部恢复同排，路径可复制，管理操作折叠。基线始终可直选。
- [x] 仅恢复当前项目的模型及选项、团队、环境、权限和基线；撤销保留显式无团队。切换项目不串写，归档只读。
- [x] 正式接线后重启读回，新对话采用恢复后的值；其他项目及全局不变。

## 执行步骤（Tasks）

- [x] B4 交互稿确认。
- [x] 同构 Story 签字后替换旧面板，核对 Host 保存与恢复。

## 验收证据

B4 已确认，真实组件候选位于 Design-Only / Project Settings。首次快检发现工作项缺少本节，已补。Story 数据仅在本地内存中变更。

候选 V1：design-only-project-settings--project、design-only-project-settings--long-name。Chrome 深色 900×900、浅色 400×900 下，项目行状态及恢复按钮同排；基线 dev → 全部恢复为自动、团队跟随全局 → 撤销回 dev → 切换 66Cafe 仍为自动。候选阶段未接正式入口。

用户已明确通过 a28132d1d 的 Story V1。两个 Story 与正式设置共用 SelectedProjectPanel，移除旧布局。UI 偏离：沿用原设置外壳，空闲项目不显示运行中；无新增布局偏离。归档项目在选择器中标记，两个归档 Story 均能选中 LegacyNotes。

Chrome + 隔离 Host：Demo808 指定 dev、本地、只读、显式无团队、模型和 high 选项。全部恢复与撤销各一次 PATCH 200；重启读回原五项，另一个项目仍是 worktree。再次恢复后新对话显示 main，重启读回仅余另一项目的覆盖。归档后可选中只读面板并恢复。未调用真实模型。

首次接线快检发现未消费的类型导出，已改为模块内类型。pnpm run verify 六项检查、43 文件 434 测试通过。独立验收见下。

独立验收 3910feb5f：隔离 Host 与 Chrome 验证路径复制、基线直选、归档只读、恢复与撤销、跨重启和跨项目隔离。使用本地未登录 Codex，不发送推理请求。项目 A 新草稿由 GPT-6.2-Sol / High / Auto 恢复为 GPT-6.3-Astra / Low / Read only，新浏览器上下文一致，项目 B 与全局未变。恢复后基线 main。

L2 前两次 P15 超过 5 秒，单项通过；CPU 0–5 复跑委派测试第 931 行失败（#811，目标分支已合 #814）。保留原限制，在 CPU 12–19 完整运行 pnpm run verify，六项检查、43 文件 434 项通过。独立记录：pr-809-3910feb5f/verify-cpu12-19.log、21-comparison.json、35-offline-comparison.json。
