---
milestone: M1.11
feature: bugfix
status: verifying
ref: https://github.com/cacayue/workloom/issues/842
---

# 侧栏归档失败按目标对话反馈

## 验收标准

- [ ] 宽屏和窄屏打开 A，在侧栏归档有后台任务的 B。立即显示 B 的标题和阻塞原因，关闭后仍在 A，两个对话的任务均未停止。B 空闲后重试成功，仍可撤回。

## 执行步骤（Tasks）

- [x] 沿用 [#754](background-jobs-review.md) 的确认停止规则。按操作目标展示归档失败，仅技术异常提供诊断复制，核对收尾错误仍在原处。

## 验收证据

初版隔离 Host 与 Vite，Chrome 1200×760、400×740：用两个真实后台任务构造重启后状态未确认的场景。查看 Alpha，右键归档 Beta，弹窗指向 Beta；Esc 或关闭后仍在 Alpha，两项服务仍 active。展开诊断读到 Workspace:Busy。收尾 Alpha 仍显示原警告条。独立停止 Beta 测试服务并重启隔离 Host 后，归档 Beta、撤回，列表恢复。浅色反向操作指向 Alpha。未验证安装版。

check:fast、tokens:check 通过。复用标准 Dialog；无新增样式偏离。仅归档错误按目标弹出，避免切换当前阅读对话。人工复核待完成。

[标准弹窗](action-dialogs.md)接入后，隔离 Host 1440px 和 400px 从 Alpha 归档 Beta，取消保持 Alpha，查看任务只展开 Beta-preview；两项服务仍活跃。窄屏首次侧栏未收起，修正导航后按相同步骤重验通过。空闲 Gamma 可归档和撤回。阻断请求可复制诊断；另一次由 Host 完成写入后丢弃回执，刷新列表仅重读，归档请求共一次，数据库仅 Gamma 已归档。
