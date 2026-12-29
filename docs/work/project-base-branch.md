---
milestone: M1.11
feature: foundation
status: open
ref: https://github.com/cacayue/workloom/issues/775
---

# 项目默认基线分支

## 验收标准

- 设置项目基线后重启，新对话隔离工作树从该分支创建；本次改选不影响下次或主目录。
- 指定分支失效阻止发送并保留草稿，重选后可继续。仅未配置时按仓库默认、当前分支推断。

## 执行步骤（Tasks）

- [x] 接通项目设置、草稿和 Host 创建校验，不改已有工作树。
- [ ] 检查实际起始提交和失效恢复，合回 milestone/m1.11。

## 验收证据

看板《项目默认基线分支》v1，基线 f4e48514。设置覆盖由 contracts 定义，项目设置复用既有保存路径；Host 从本地 origin/HEAD 解析可用分支，草稿仅初始化一次。保留已有创建前校验和 origin 优先策略。

本地 check 六项通过，43 个测试文件、436 项通过。隔离 Host + Chrome：主目录 dev、默认 main，项目指定 topic 时新对话显示 topic，设置改为 dev 后重启读回 dev。Host 测试驱动：不存在的分支返回 Git:BranchNotFound，无新工作树；同一请求重选 topic 创建于 973f303，主目录保持 850ad9c。浏览器失败后草稿恢复与独立验收待补。

专用分支 feat/issue-775-project-base-branch 已从 f4e48514 快进到 f6b5c123。主仓仍在 main，原 delivery start 报 BASE_IN_USE。
