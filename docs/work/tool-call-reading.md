---
milestone: A2
feature: bugfix
status: verifying
ref: https://github.com/cacayue/workloom/issues/669
---

# 从工具步骤复制多行命令并定位错误输出

## 验收标准

- [x] 第 23 批：实时工具步骤中，多行命令的换行、引号、缩进、连续空格、中文和长路径可见、可复制；短命令仍可辨认。
- [x] 第 24 批：真实失败能辨认步骤、原因和退出码；能从长输出定位对应原文及文件位置，区分完整输出、受限末尾与无原文的历史。
- [x] 输入、输出、选区和折叠状态不能串步骤。保留历史脱敏和 64 KiB 实时上限。

## 执行步骤（Tasks）

- [x] 从隔离工作台执行本地多行命令、短命令和缺失文件的真实失败，比对原生事件、界面和剪贴板。
- [x] 共用一个展开区域，在同构 Story 中分别比较命令保真和错误定位，签字后接入。
- [x] 按[工具结果](../../.agents/skills/verify/features/workbench-tools.md)从正式入口独立复验，核对实时、结算和收起后的不同可见范围。
- [ ] 合入后人工验收：从工具步骤复制多行命令，用错误定位读到原因及文件位置。

## 验收证据

2026-12-27 · 4cdfecde。真实 Host 297dc6d3，隔离本地 Codex 0.180.0 的 thread/shellCommand，无模型请求。360px 下原生选中复制把四行变成一行，短 Git 命令已有可辨摘要。读取不存在的文件时真实进程退出 1，工具失败、整轮结束。已有定位能找对步骤和错误摘要，但原文框从顶部打开，错误行在 38,429px 长的内容末端；CLI 输出 81,030 字节，Host 实时只保留 65,536 字节。见本机 typography-reading/workloom/reading-21 下 03-command 和 04-stack 的 baseline。

2026-12-27 用户确认两项采用 [Story](../../apps/desktop/src/features/thread/command-reading.stories.tsx) 右侧 V1。签字证据：03-command/answer.html、03-command/story、04-stack/story。正式步骤复用 [CommandReading](../../apps/desktop/src/features/thread/command-reading.tsx) 和已有 CopyText；定位只滚动到最后一次出现的错误摘要，不重新渲染输出或恢复已释放的内容。UI 偏离：无。

首次独验：第 23 批多行命令键盘和拖选均为 224 字节；第 24 批读取缺失文件时，步骤、退出码、定位和末尾复制正确，但选区在日志窗口移动后丢失。见 03-command/independent/27 至 29。第 335 行仍在，起点从 1260 变为 742；DOM 同节点写回也清空选区，见 04-stack/selection-root.json。复用回答区的选区快照，用旧尾与新头的连续重叠校准偏移和框内位置。找不到、重叠有歧义或已关闭时不恢复。

同条件独立复验通过，见 03-command/independent-v2/verdict.md 和 ledger.json。Host f14850cd，根 check 六项、43 文件 436 项全通过。第 335 行在结算前后均距框顶 32px，直接复制仍得 49 字节；移出窗口的第 301 行不再选中（04-stack/retained/eviction.json）。四行命令 224 字节，短输出追加后完整复制 275 字节。真实退出 1 的 81,035 字节输出可定位到 ENOENT 和 .mjs:12:18，键盘复制末尾 65,536 字节；关闭、重新打开和新客户端只见历史许可摘要。

首轮预览的原生分片在第 895 行把“交”拆成两个替换字符，按钮与 Host 收到的分片一致；本轮三条命令分片均与终态一致。此处承诺复制当前可读原文，不能据此认定上游分片差异已消除。见 03-command/independent/native-delta.json。

## RC.16 复核 · 转入 A2

第 23、24 批 Host f14850cd 独立复验通过：四行命令复制 224 字节，日志移动后选区保留，真实退出 1 可定位 ENOENT 和 .mjs:12:18，尾部保留 65,536 字节。

下一步：用户从安装版工具步骤复制含中文、引号与缩进的多行命令，定位失败原因、退出码和文件位置，确认结算与折叠后可见范围。
