---
milestone: M1.10
feature: delivery-trace
status: verifying
ref: https://github.com/cacayue/workloom/issues/513
---

# [Fix] M1.10 成员插话交付与原件定位

## 验收标准

- [x] 插话按原送达事件展示，结算与执行分别定位，拒绝错绑

## 执行步骤（Tasks）

- [x] 核对四种查询、历史原件与重启读回

## 验收证据

隔离 Host + 受控 Provider：父线程发起只读委派，向运行中的 A 插话，再排队追问。结算 B 保留成果引用，成员详情的 executionRunId 指向 A；B 无独立 Attempt。按 command、input、thread、A、B 查询，重启前后均为 delivered，delivery_seq 均为 11。

清除隔离现场的 B 正文缓存后仍读回首轮报告。把 B 的 Attempt 错绑到后续追问，原件匹配为空、原生正文不可读。使用 A 代替 B 请求成果返回 Delegation:NotFound。

首次重启对比跨过父线程领取通知，历史 claimed_at 和父 Run 发生改变。以领取完成为基线，读取前后委派、历史、Attempt、输入和 Run 五表一致，读取与消费计数均为零。待独立验真。
