# 工作台工具

**终端/命令输出卡片（M1.5 F4）** · [Desktop 4A](../RUNBOOK.md)：在工作区线程展开本轮命令，核对命令行、合并输出（不分 stdout/stderr）、退出码与终态，再折叠。窄屏摘要可省略，长行在详情内滚动，页面不横溢。按 runId 和 toolCallId 对照 Host 时间线与线程历史工具详情；实时输出只保留末尾 64 KiB。

打开差异查看器并切换文件。比对选中文件路径、补丁和当前选择；失败重试后旧补丁不能冒充新结果。

视觉状态以[设计契约](../../../../ui-design/DESIGN.md)为准。

- `BD-WT-01` · [L2](../../../../apps/server/src/runtime/__tests__/http-sse-contract.test.ts)：终态前送完文本；断开一个订阅不影响另一个。按游标补帧，超窗提示重同步，断连释放监听与心跳。
- `BD-WT-02` · [L2](../../../../apps/server/src/runtime/__tests__/http-sse-contract.test.ts)：拒绝跨站读写、文件越界、伪造图片与跨线程附件。通用 HTTP/oRPC/附件错误为 `{ error }`；工作区文件越界为专用 `{ code: "OUT_OF_SCOPE", message }`。
