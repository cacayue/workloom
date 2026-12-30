---
milestone: A2
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/754
---

# 后台任务与历史预览 · 开发切片 2026122917

## 验收标准

从[工作台](../architecture/03-workbench-and-tools.md)常驻概览或窄屏顶栏查看运行任务，用独立弹窗查看日志、确认停止与重试，区分历史快照。每项任务只属于一个线程，列表、计数、异常、日志和控制均限当前线程。候选 B 已获用户签字，接入真实 Host 与正式工作台。

## 执行步骤（Tasks）

- [x] 制作同构 Story，检查宽窄屏与异常恢复，交用户评审。
- [x] 接入 Host、MCP、工作台与历史快照。
- [ ] 正式安装环境人工体验。

## 验收证据

Design-Only/BackgroundJobs，候选 B 已通过。使用真实 Host、隔离工作区、受控 Provider 和已构建桌面页面。启动请求重放得到同一实例；Run 完成后服务可达。另一线程列表为空、停止返回 404，只读调用拒绝。真实界面停止后端口关闭，初次打开快照误入任务详情，修复后原轮显示保存版，指定 Story 在沙盒内可交互。Host 正常退出回收服务，重启后原状态为 stopped，手动重启读回新内容，原快照不变。

选择复用用户级 systemd 管理进程树，避免绑定 Provider 或引入独立终端守护进程。当前只验证 Linux，未接真实账号。按用户要求移除固定工具清单和静态指纹比对，保留作用域及行为检查。

## RC.16 复核 · 转入 A2

PR #756 的 Linux 隔离 Host 验证了跨线程停止返回 404、停止后端口关闭、重启后旧快照不变；候选 B 已签。

下一步：用户在安装版宽窄窗查看任务、日志及异常，确认停止与重试只影响当前线程，历史预览仍是保存版。

## 浮窗调整 · v2 已签字

Design-Only/BackgroundJobs/Floating：对话容器达到 1120px 时常驻 280px 摘要框，可收起。窄屏共用概览入口，保留异常提示。任务、底稿、成员独立折叠。任务和底稿详情用弹窗；点击成员直接打开右侧会话，窄屏先收起概览。切换时保留底稿阅读位置和引用。保留候选 B 作历史对照。

### 常驻概览 v2 · 已签字

- 候选：`apps/desktop/src/components/workbench/floating-jobs.tsx`，Story `design-only-backgroundjobs--floating`，Workloom 预览「工作台 · 常驻概览 v2」。
- 1440px 浅色、400px 深色：概览 → 林澈 → 打开成员会话 → 返回上一对话。复用成员目录和原会话跳转，不重复显示成员列表。Storybook 构建、check:fast 通过。
- 旧版 B 签字不覆盖 v2。用户已明确批准 v2 并授权重构，接入 ThreadBackgroundJobs，真实 Host 核对成员与待确认请求、线程隔离、停止和快照；本版未做完整 a11y 复验。

### 2026-12-30 · v2 正式接线

ThreadBackgroundJobs 复用获签 FloatingJobs 和原线程查询、控制接口。旧版仅用于对照 Story。UI 偏离：正式窗口已有标题时沿用外层标题；已选团队保留在概览内，空概览不占位。按容器而非整窗计算 1120px，避免侧栏挤压正文。

首次正式构建因 overviewIssues 复数资源缺失失败，补齐中英文复数形式后 desktop build、tokens:check、check:fast 通过。隔离 Host 首次无模型返回 ModelUnavailable，改用受控 Provider。正式构建页面实测 1580px 双主题、400px 窄屏，读取隔离任务日志、重试、确认停止，新实例已停止、原任务已完成。Esc 回日志按钮。切到空线程日志入口从 2 变 0，返回恢复 2。底稿引用、成员往返已有 Story 证据，真实 Host 非空底稿、成员待确认和历史快照仍待独立验收。
