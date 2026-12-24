---
milestone: M1.10
feature: bugfix
status: verifying
ref: https://github.com/cacayue/workloom/issues/556
---

# [Refactor] Codex 项目技能发现与隔离草稿发送

## 验收标准

同一 Codex 实例下，普通和隔离草稿均可用 $ 选项目技能；创建工作树后仅按目标目录复验并发送，检查运行回执。缺失、禁用或同名不同来源不得替换发送，保留草稿。用户技能及其他驱动原有发现方式不受影响。

## 执行步骤（Tasks）

1. 工作区按 cwd 请求 Codex skills/list，替换项目扫描。
2. 允许草稿预选，落地后重绑定项目路径，沿原发送入口校验。
3. 全检、已有测试与真实入口核验。

## 验收证据

本地全检 6 项和 434 个测试通过。首轮插话回归、未挂载进程继承 MCP 环境问题已修复；并行构建时 P15 超时，原预算串行全套复验通过。

真实 Host 返回 14 个启用项目技能；桌面构建在隔离模式搜索并选中 workloom-host。独立样例仓库首发成功，保存目标工作树路径，回执 explicit、unknown。目标缺失时 409 TargetBlocked，回滚后 0 个槽位。禁用与同名替换尚未专项实测。
