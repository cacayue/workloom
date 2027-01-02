---
milestone: M1.11
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/911
---

# [Desktop] 收尾与归档时确认关闭后台服务

## 验收标准

- [ ] [验收矩阵](../plans/2027-01-02-thread-close-jobs/PLAN.md#独立验收)：阅读 A 时操作 B，取消两侧均不变，关闭只停 B 的已列实例，确认端口退出、原操作完成且可撤回。

## 执行步骤（Tasks）

- [x] P0 统一生命周期失败分流和任务状态文案。
- [x] P1 同构 Story 人工签字。
- [x] P2 接线并撤旧，同步产品说明。
- [ ] P3 真实桌面独立验收。

## 验收证据

P0：顶栏、侧栏已有 finishThread；集中失败分流并共享任务状态标签。原占用反馈保留到 P2 替换。

P1：[组件](../../apps/desktop/src/components/workbench/finish-jobs-dialog.tsx) · [Story](../../apps/desktop/src/components/workbench/finish-jobs-dialog.stories.tsx) · Design-Only/Finish Jobs。2027-01-02 静态构建，Chrome 320–660px，中英文、明暗，Settle 等待与取消、Esc，Archive 遮罩退出，Long List 关闭，Retry 部分失败后焦点回到返回并可重试。首次快检提示状态标签需用 output，修复后 check:fast 通过。仅界面夹具，用户已签字，已接入正式入口。

### P2 开发自验 · 2027-01-02

已删除归档跳转概览链路，收尾和归档复用确认弹窗。[Host](../../apps/server/src/runtime/runtime-host.ts) 校验版本与活动，按目标线程和已确认实例停止，沿用生命周期写入和撤回。首次全检发现移除旧入口后遗留类型导入，修正后 check:fast、verify 通过（43 文件，434 项）。

Chrome + Vite 正式入口，隔离 Host、独立数据库和 systemd 用户服务，无模型调用。首次只复制隔离数据库被独立删除证据校验拒绝，改由 Host 原生初始化后仅注入合成会话和预览记录。

- 1250×800：在 Alpha 归档 Beta，取消后同名服务 18681、18682 均返回 200。确认后仅 18682 关闭，Beta 读回 archivedAt，仍在 Alpha。400×740 重验 Esc、归档及撤回，恢复 Beta 不重启服务。
- 顶栏收尾：无服务直达，可撤回。首次替换实验选中历史记录导致端口冲突，不计通过；改为重启在用实例后旧清单请求返回 409，端口仍返回 200，显示清单变化。再次确认后端口关闭，settledAt 写入，撤回后清空。
- 400px：Gamma 停止请求由 Host 成功处理后丢弃响应，只发一次停止请求，18683 关闭，读回已收尾。
- 两项服务：拦截首次批量请求，另行停止第一项并中断请求。弹窗保留已停止项，重试从两项减为一项，18681、18684 均关闭后收尾。此项为传输故障注入，未模拟系统管理器拒绝停止。

以上为开发自验。P3 仍需独立桌面验收。
