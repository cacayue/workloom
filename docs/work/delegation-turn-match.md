---
milestone: M1.11
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/811
---

# 按线程匹配只读委派测试中的启动回合

## 验收标准
- [x] 只读父线程拒绝可写委派，允许只读成员；禁用协作时仍拒绝派发。

## 执行步骤（Tasks）
- [x] 4B 授权修改 apps/server/src/runtime/__tests__/orchestration-facade.test.ts 的并发回合匹配，保留权限断言。

## 验收证据
基线 1b0d53d27 服务端套件 197/198，第 931 行失败；同基线全仓 434/434。前序父线程可因成员完成而再次进入共享启动队列，不能用队首代替目标线程。
修复后 pnpm --filter server test 通过 28 个文件、198 项，保留原权限断言。
