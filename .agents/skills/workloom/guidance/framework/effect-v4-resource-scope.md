---
id: effect-v4-resource-scope
domain: framework
baseline: Workloom / Node 24 / TypeScript 6
triggers: effect 资源 scope layer 释放
enforced_by: review
---

# 让 Host 的资源随作用域释放

Host Scope 内 acquireRelease 成对，禁共享顶层启动连接或 Fiber。检查获取失败、成功和中断，退出读回进程及连接。
