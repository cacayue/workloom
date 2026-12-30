---
milestone: M1.11
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/791
---
# 修复运行中插话排在回复之后的问题

## 验收标准
- [ ] 两次插话分别位于对应回答之前，运行结束和刷新后顺序不变。

## 执行步骤（Tasks）
- [x] 以已投递输入的时间定位下一条助手消息，保留工具顺序和原生回显去重。

## 验收证据
在 bb2fa811 工作树使用隔离 Host、Chrome 和真实 Codex，原会话两条问题均排在回答之后。修复后重开原会话顺序正确；新一轮两次 steer 均返回 200，运行中看到进度回复，转向后得到 3+4 的结果 7，完成及刷新后均按问答交替展示。待独立复验。
