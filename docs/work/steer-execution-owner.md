---
milestone: M1.10
feature: delivery-trace
status: done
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

首次重启对比跨过父线程领取通知，历史 claimed_at 和父 Run 发生改变。以领取完成为基线，读取前后委派、历史、Attempt、输入和 Run 五表一致，读取与消费计数均为零。

独立验真 13112099：新隔离 Host 实际 agent_spawn，受控 Provider。上述五个查询重启前后均 delivered、序号 11。A 唯一 Attempt 计 14 个模拟 token，B 无 Attempt 且不重复计费。Desktop 从 B 的 Results → View member 打开原成员，显示 A 的 Attempt 与 First report，后续 C 的 Later report 未覆盖它。页面访问前后五表一致，普通历史正文可回查，错绑 C 无原件及正文，错误父对象读成员和成果均 404。全量检查 6 项、43 文件 434 项测试通过。后台命令在最后一次只读核对后退出码为 -1，正常退出另由打包候选验证。
