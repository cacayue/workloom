---
id: security-review-checklist
domain: engineering
baseline: Workloom
triggers: authentication secrets permissions 鉴权 权限 输入
enforced_by: review
---

# 沿信任边界审查输入和权限

从外部输入追到最终写入：在入口验证结构，在服务端按当前主体和目标对象授权。查询参数化，秘密走安全存储；检查错误响应和日志不泄露凭据。记录受影响路径与证据。
