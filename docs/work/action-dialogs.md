---
milestone: M1.11
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/831
---

# 标准反馈与确认弹窗 · 五处业务接入

## 验收标准

- [ ] 两种标准弹窗复用 Dialog。双主题、中英文、窄屏可用；危险操作聚焦取消，等待时拒绝重复点击，失败原位恢复，关闭回到触发按钮。

## 执行步骤（Tasks）

- [x] 采用极简反馈设计，接入归档与设置失败、退出、放弃修改、后台任务确认。保留其余 20 处。

## 验收证据

组件候选：[ActionDialogs](../../apps/desktop/src/components/ui/action-dialogs.tsx) · [Story](../../apps/desktop/src/components/ui/action-dialogs.stories.tsx)。使用 Dialog 的 action 版式避免重复关闭按钮；危险确认和放弃编辑都优先聚焦安全选项。Story 的回执是交互演示，不操作真实任务。

首次快检发现 finalFocus 可选类型不匹配，修正后 check:fast、tokens:check、Storybook 构建通过。Chrome 打开 9 个场景，ui:inspect 核查 400px 双主题归档、停止、放弃编辑，另查英文长标题 320px、Esc 返回与设置失败重试。归档展开诊断的 axe 局部扫描无违规。以上为首版，展开诊断已由下述设计取代。

用户通过极简设计后，业务阻塞只提供处理入口，技术异常提供复制诊断。剪贴板不可用时才显示可选中文本。沿用 Dialog 标准材质，新增 action 版式，不改默认外观。

首轮快检发现导航与展开状态在 Effect 同步写入，改由点击请求和目标线程派生。check:fast、tokens:check、Storybook 构建通过。隔离 Host 浏览器阻断设置读取后恢复网络，重新读取进入通用设置。退出窗口、放弃编辑、任务停止与重启在对应业务 Story 验证；Esc 后草稿保留。原生退出及安装版待人工体验。12 个选取 Story 在 1280px 观察，无横向溢出，不等同于 20 个保留调用方的全部运行验收。
