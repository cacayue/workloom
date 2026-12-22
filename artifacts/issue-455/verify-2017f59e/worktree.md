# #455 开发 Host · WorktreeUnavailable 即时读回

**PASS（仅此场景）**。2026-12-22 15:19 上海，Node 24.21.0。候选 2017f59e，现场 HEAD bb467c5e 相比候选仅报告和工作项文档不同。复验[原反例](../verify-66e0d5ca/verification.md)。

从 delegation-control-plane-sse.test.ts 复用 makeDelegationProvider、withHost 和 httpJson，经 node --input-type=module-typescript 从标准输入启动 createHostProgram，回环随机端口，每轮独立 HOME、TMPDIR、临时 Git 项目、Host 数据和预建 0700 测量目录。两轮结束时写入器 available=true、losses 为空。预检未创建测量目录时 20 次均 404，未满足采集前提，不计入下述结果。

每轮 20 组随机 UUID 线程、命令和未注册项目，codex/test、read-only。POST /api/threads/launch 收到 409 Runtime:WorktreeUnavailable 并解析响应后，立即 POST /api/run-details/query（by=command，id 为原命令），不等待、不重试。开发实例 04bab6aa、0bfeeade 各 20/20 首查 200，每次仅一条 rejection，事实仅 stage=rejected、reason=Runtime:WorktreeUnavailable 和 observed_at_ms。

每轮末条仅换为已注册项目，再原样重发一次。两次均 200，命令 473aeac1 对应同一 Run 7439d427；第二轮命令 14be3f60 两份回执均为输入 4b70252c、Run 8bf51201。第二轮重送后收到执行器 started，打开会话一次，按命令读回一个 Run、一个 Attempt 37d338de。

[包内 ModelUnavailable](verification.md) 是另一拒绝路径，未计入本次样本。
