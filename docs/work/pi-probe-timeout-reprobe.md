---
milestone: M1.10
feature: bugfix
status: done
ref: https://github.com/cacayue/workloom/issues/718
---

# Pi 首次探测超时后立即重探可恢复

## 验收标准

- [x] C34：首次超时零派发，解除挂起后立即重探真实隔离 Pi 可恢复，无残留进程或迟到覆盖，保留预算、并发合并和禁用语义。

## 执行步骤（Tasks）

- [x] 复现首败，修复探测生命周期，核对其他驱动、全检后交独验。不涉及账号、模型调用或权限调整。

## 验收证据

基线 65371863，原生隔离记录在 `~/.local/share/agent/artifacts/Workloom/architecture-46/native/718/`。空 HOME 与独立 Pi 目录，包装程序挂起 20 秒，实例预算 500 + 5,000 毫秒。首次探测持有共享快照锁，手动刷新超时仅取消等待者。Pi 现在按原实例时限中断整个 RPC 探测，退出作用域后才缓存成功值。

- baseline.log：首次刷新 5,506 毫秒超时，模型解析再等 5,505 毫秒；解除挂起后重探 5,501 毫秒仍失败。
- candidate.log：首次刷新 5,506 毫秒超时，模型解析 12 毫秒内拒绝，未进入模型执行；解除后 234 毫秒恢复 installed=true、warning（隔离环境未登录）。Codex 和 Antigravity 未登录对照通过。
- late.log：重探后原进程组已不存在，第 21,934 毫秒快照时间戳未变。disabled.log：禁用实例列表和全量刷新保持 disabled，单独刷新拒绝，包装程序零启动。
- check.log：全检 6 项通过。test.log：43 文件、436 项通过，包含首次探测期间并发刷新合并。由交付负责人独立验真。

## 独立验收 · 6b596399

首次探测 5,508 ms 超时，派发返回 409，零 Run。解除挂起后 340 ms 恢复，旧进程退出，无迟到覆盖；禁用实例零启动，相关套件 8 项通过。快照合并不等于 HTTP 共享时限：并发刷新两次均返回 503，合计观察到 10,505 ms。

证据：~/.local/share/agent/artifacts/Workloom/architecture-46/native/ind-718/index.html。另测 C23 时供应商返回 403，未触发审批，单列待验。
