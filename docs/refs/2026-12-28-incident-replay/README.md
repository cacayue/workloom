---
title: 从外部事故选择回归场景
status: distilled
non_normative: true
source: yetone/alma postmortem (5e1ab4aa)
domains: [runtime, verification]
open_questions: []
adopted_by: []
---

# 从外部事故选择回归场景

左列是 Alma 报告，后两列是给 Workloom 的假设。按当前功能和授权选取相符的一行；平台、协议或行为不同就跳过。未在本仓复现，不能据此报缺陷或新增门禁。

| 上游症状 | 尝试触发 | 观察什么 |
| --- | --- | --- |
| [切线程串消息](https://github.com/yetone/alma/blob/5e1ab4aa3e61ea9757f47109995398a2f545840b/postmortem/003-thread-switching-data-leakage.md) | A 生成时切到 B，再让 A 请求审批 | B 不显示 A 的内容，审批回到 A |
| [旧快照吞消息](https://github.com/yetone/alma/blob/5e1ab4aa3e61ea9757f47109995398a2f545840b/postmortem/011-thread-state-snapshot-clobber.md) | 首帧后收到旧快照，再发第二轮 | 无需刷新，两轮都在且各出现一次 |
| [子任务刷新后消失](https://github.com/yetone/alma/blob/5e1ab4aa3e61ea9757f47109995398a2f545840b/postmortem/013-subagent-streaming-persistence.md) | 委派流式输出中切走，完成后重开 | 成员、结果和最终状态仍属原委派 |
| [原生会话与目录不符](https://github.com/yetone/alma/blob/5e1ab4aa3e61ea9757f47109995398a2f545840b/postmortem/743-codex-opened-another-projects-session.md) | 从 A 目录打开 B 的原生会话 | 核对原生 ID，身份不明不向 A 写入 |
| [折叠后漏审批](https://github.com/yetone/alma/blob/5e1ab4aa3e61ea9757f47109995398a2f545840b/postmortem/747-an-approval-waited-inside-later.md) | 离开父线程，子任务等待审批，错过通知 | 重连能找到待办，处理后不再提示 |
| [输出小但读入大](https://github.com/yetone/alma/blob/5e1ab4aa3e61ea9757f47109995398a2f545840b/postmortem/750-one-read-of-a-big-log-took-760-mb.md) | 固定预览长度，放大日志和 Git 差异 | 比较读取量与峰值内存，识别全量缓冲 |
| [重试重复](https://github.com/yetone/alma/blob/5e1ab4aa3e61ea9757f47109995398a2f545840b/postmortem/004-chat-streaming-retry.md) | 回复中断后重试并重连 | 每次尝试可区分，迟到片段不拼入新回复 |
| [窗口销毁后回调](https://github.com/yetone/alma/blob/5e1ab4aa3e61ea9757f47109995398a2f545840b/postmortem/005-electron-object-destroyed.md) | 请求未完成时关窗再开 | 迟到回调不访问旧窗口，新窗口可操作 |
| [模型开关回退](https://github.com/yetone/alma/blob/5e1ab4aa3e61ea9757f47109995398a2f545840b/postmortem/006-plugin-provider-models-race.md) | 改模型后立即改语言，等旧请求返回 | 重启后两项修改都保留 |
| [工具协议转换失败](https://github.com/yetone/alma/blob/5e1ab4aa3e61ea9757f47109995398a2f545840b/postmortem/007-gemini-proxy-json-schema.md) | 经自定义端点调用带嵌套参数的工具 | 核对实际参数和结果，不以连接成功代替调用 |
| [空选择泄出全工具表](https://github.com/yetone/alma/blob/5e1ab4aa3e61ea9757f47109995398a2f545840b/postmortem/011-full-tool-catalog-leak.md) | 自动选择无匹配 | 查出站工具名，空集不扩大为全部工具 |
| [重新生成闪回](https://github.com/yetone/alma/blob/5e1ab4aa3e61ea9757f47109995398a2f545840b/postmortem/012-ambiguous-broadcast-semantics.md) | 重试时插入旧广播 | 逐帧检查，旧版本不短暂夺回当前视图 |
| [ACP 接入异常](https://github.com/yetone/alma/blob/5e1ab4aa3e61ea9757f47109995398a2f545840b/postmortem/018-acp-codex-integration.md) | 连接后发送、取消，再续聊 | 核对原生会话与终态，不以握手代替回合完成 |
| [增量卡顿](https://github.com/yetone/alma/blob/5e1ab4aa3e61ea9757f47109995398a2f545840b/postmortem/019-streaming-delta-performance.md) | 长历史中连续推小片段 | 比较到达和绘制时间，末尾内容与回放一致 |
| [滚动状态错位](https://github.com/yetone/alma/blob/5e1ab4aa3e61ea9757f47109995398a2f545840b/postmortem/025-chat-scroll-state.md) | 在 A 上翻历史再切到 B | B 的定位与回底按钮符合自己的滚动位置 |
| [压缩后用量陈旧](https://github.com/yetone/alma/blob/5e1ab4aa3e61ea9757f47109995398a2f545840b/postmortem/027-compact-messages-feature.md) | 跨压缩阈值再续聊 | 按压缩后的上下文核对用量与下一次触发 |
| [停止后工具仍运行中](https://github.com/yetone/alma/blob/5e1ab4aa3e61ea9757f47109995398a2f545840b/postmortem/035-tool-state-management.md) | 工具执行时停止，收到迟到结果 | 工具卡与 Host 最终状态一致 |
| [慢下载拖住后续](https://github.com/yetone/alma/blob/5e1ab4aa3e61ea9757f47109995398a2f545840b/postmortem/741-one-slow-download-held-the-rest.md) | 慢资源未完成时请求独立小资源 | 小资源可先完成，取消互不影响 |
| [图片加载后脱离底部](https://github.com/yetone/alma/blob/5e1ab4aa3e61ea9757f47109995398a2f545840b/postmortem/742-the-chat-let-go-of-its-end-while-pictures-came.md) | 底部图片延迟展开，再对照主动上翻 | 跟随时末条可见，上翻时不抢位置 |
| [旁聊跑错机器](https://github.com/yetone/alma/blob/5e1ab4aa3e61ea9757f47109995398a2f545840b/postmortem/746-side-chats-ran-on-the-wrong-computer.md) | 在不同执行环境切换后从原任务追问 | 核对实际执行环境与工作目录，不静默切回默认环境 |

若本仓复现，在工作项保留首败与版本，再按[经验索引](../../lessons/README.md)归入对应主题。当前未转为正式规范。
