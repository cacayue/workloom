---
milestone: M1.10
feature: foundation
status: done
ref: https://github.com/cacayue/workloom/issues/553
---

# 预设与 Crew 对话填表设计

## 验收标准

- [x] [计划与设计](../plans/2026-12-24-configuration-assistant/PLAN.md)经人工评审。用户已授权开发及分阶段 PR 合并。

## 执行步骤（Tasks）

- [x] 梳理现有编辑、引用、保存和补建返回路径。
- [x] 在团队编辑器内审阅双栏和窄屏。发送后手改名称，保留名称并自动填入其余字段。新版界面人工签字后接入 Host。
- [x] 真实 Provider 完成预设和 Crew 配置，保存重开并引用，独立验收通过。功能 PR 目标为 `milestone/m1.10`。
后续由里程碑负责：M1.10 整期验收及全量门禁通过后，里程碑 PR 合入 `dev`。

## 验收证据

设计入口：Design-Only / ConfigurationAssistant。用户于 2026-12-24 确认「UI通过，继续开发，完成独立验收后合并PR到milestone/m1.10」。签字范围为 v2 界面，真实链路见末次复验。

交付切片：`feat/issue-553-configuration-assistant`，基线 `fe466c83`。从工作台附件旁的预设与 Crew 入口进入。选用已登录的 Codex 或 Pi 实例；不支持无工具调用的实例只能手填，不自动替换模型。

开发自验：隔离工作区完成真实 Pi 预设生成、手改保护、补建返回、保存重开与消息引用；第二轮引用技能后局部撤销。UI 沿用签字版双栏及窄屏切换，真实弹窗保留返回入口。


首轮独立验收 d281845b 失败：嵌套补建时隐藏列表拦截 Esc 判断，丢失父子草稿；补建成功后再次带入旧角色，取消后撤销记录丢失。原证据保存在本树 `.local/verification/d281845b/553-independent-1818/`。重写复用 TipTap、引用芯片、消息渲染与现有驱动。回归须复核无菜单与有菜单 Esc、取消后局部撤销、成功后再次新建、空库补建、双项目引用、真实驱动中断及重试。

91e349c3 独立复验通过上述三处回归，但工作台 Codex 编辑 Pi 时技能目录串用，详见 `.local/verification/91e349c3/553-independent-1835/`。#553 改为按预设草稿实例和 cwd 查询，手动添加、助手引用与回填共用候选。切换实例或复制来源时取消旧请求，Host 仍独立校验。已在下一候选复验。

2026-12-24 独立实机复验通过，功能提交 68cf02c4，基线 fe466c83。Codex 与 Pi 双向切换后，手工和助手均使用预设所属实例的技能，失效引用被拒绝，迟到的成功响应未改写新草稿。Crew 补建、保存重开、工作台引用通过，未新增普通线程或运行。全检 6 项通过，434 项测试通过。本地证据：.local/verification/68cf02c4/553-independent-1853/README.md。未具备隔离调用能力的实例保留手填。
