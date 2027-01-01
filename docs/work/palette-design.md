---
milestone: M1.11
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/888
---

# 添加项目与输入候选 · V1 重构

## 验收标准

- [x] [方案](../plans/2027-01-01-palette/PLAN.md)明确目录提交、候选选择与恢复边界。
- [x] 用户确认 V1（15 场景）并授权撤旧、重构。
- [ ] 桌面原生选择器、系统输入法、读屏和其余真实会话入口人工复核。

## 执行步骤（Tasks）

- [x] 核对原目录约定与输入候选入口，登记计划。
- [x] 交付离线设计稿及复核记录。
- [x] 正式项目入口接入 V1，四处输入沿用同一 TiptapComposer，删除重复的设计编辑器和悬停改选。

## 验收证据

V1 · [15 个场景](../../apps/desktop/src/components/workbench/palette-v1.stories.tsx)，Storybook 的 Design-Only / Palette V1。首次 lint 的语义标签与状态更新问题已修正。重建后 tokens:check、check:fast 通过。

- Empty：悬停上一级后按 Enter，离线回执为 /home/dev/Tools/AvMagpie；方向键选中上一级后仅返回 Tools。
- Main：悬停 PLAN.md 后回车仍插入 README.md。四个入口复核点击、重排与删除；另查目录乱序、失败恢复、双主题、中英文及 400px 长路径。
- 仅离线设计评审。组合事件不替代系统输入法，真实读屏和 Host 结果留正式接入后复核。

### 实施复核 · 2027-01-01

基线 d658df4c7。隔离 Host + 浏览器：侧栏添加项目，首次选择已有 Git 仓库的非根子目录，Host 拒绝登记，输入及错误可见。原限制保留。另选独立 Tools/AvMagpie，悬停上一级按 Enter，重载及数据库确认根路径为 Tools/AvMagpie。零匹配新目录 Studio 关闭 Git 后创建，侧栏、项目记录与磁盘一致，未生成 .git。主会话 / 切换命令，Esc 保留草稿。

正式组件 Story：四个入口的候选确认、命令与技能；主会话倒序后仍选 README.md，移除后 Enter 不插入也不发送，重新选择可继续。目录 A 迟到不覆盖 B，提交失败后重试成功；400px 长路径与成员追问浮层已目视复核。首次换用正式编辑器时演示缺少焦点，改用编辑器 focus 句柄后复验。check:fast、Storybook 构建通过。
