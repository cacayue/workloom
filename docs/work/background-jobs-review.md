---
milestone: M1.10
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/754
---

# 后台任务与历史预览 · 开发切片 2026122917

## 验收标准

从[工作台](../architecture/03-workbench-and-tools.md)右侧或窄屏顶栏查看运行任务、日志、当前线程行内停止确认与重试，区分历史快照。每项任务只属于一个线程，列表、计数、异常、日志和控制均限当前线程。候选 B 已获用户签字，接入真实 Host 与正式工作台。

## 执行步骤（Tasks）

- [x] 制作同构 Story，检查宽窄屏与异常恢复，交用户评审。
- [x] 接入 Host、MCP、工作台与历史快照。
- [ ] 正式安装环境人工体验。

## 验收证据

Design-Only/BackgroundJobs，候选 B 已通过。使用真实 Host、隔离工作区、受控 Provider 和已构建桌面页面。启动请求重放得到同一实例；Run 完成后服务可达。另一线程列表为空、停止返回 404，只读调用拒绝。真实界面停止后端口关闭，初次打开快照误入任务详情，修复后原轮显示保存版，指定 Story 在沙盒内可交互。Host 正常退出回收服务，重启后原状态为 stopped，手动重启读回新内容，原快照不变。

选择复用用户级 systemd 管理进程树，避免绑定 Provider 或引入独立终端守护进程。当前只验证 Linux，未接真实账号。按用户要求移除固定工具清单和静态指纹比对，保留作用域及行为检查。
