---
milestone: M1.11
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/808
---

# 项目设置与默认值恢复

## 验收标准

- 工作区 → 项目设置，项目名、状态及全部恢复同排，路径可复制，管理操作折叠。基线始终可直选。
- 仅恢复当前项目的模型及选项、团队、环境、权限和基线；撤销保留显式无团队。切换项目不串写，归档只读。
- 正式接线后重启读回，新对话采用恢复后的值；其他项目及全局不变。

## 执行步骤（Tasks）

- [x] B4 交互稿确认。
- [ ] 同构 Story 签字后替换旧面板，核对 Host 保存与恢复。

## 验收证据

B4 已确认，真实组件候选位于 Design-Only / Project Settings。首次快检发现工作项缺少本节，已补。Story 数据仅在本地内存中变更。

候选 V1：design-only-project-settings--project、design-only-project-settings--long-name。Chrome 深色 900×900、浅色 400×900 下，项目行状态及恢复按钮同排；基线 dev → 全部恢复为自动、团队跟随全局 → 撤销回 dev → 切换 66Cafe 仍为自动。未接正式入口。
