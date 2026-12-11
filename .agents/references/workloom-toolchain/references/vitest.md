# Vitest 定向测试

核心项目（server、contracts、provider-core、scripts）使用 Vitest（禁止新建 `node:test` 测试）。根目录运行 `pnpm test` 执行全部项目，包目录或根过滤运行 `pnpm --filter <包名> test`（或 `pnpm exec vitest run <测试文件路径>`），定位单个用例时加 `-t '<用例名>'`。Effect 测试使用 `@effect/vitest`（虚拟时钟与纯内存测试用 `it.effect`，真实子进程或真实时钟用 `it.live`），对照[Effect 4 测试参考](../../../skills/workloom/resources/upstream/effect-v4/testing.md)。

- **夹具解耦**：内存传输/进程夹具保持“默认直通 + 通道可覆写 + 生命周期控制柄外露（如 `exitWith`）”，避免往夹具里加单测专用布尔开关。含 `Stream.onEnd` 排空等待时，默认 `stderr` 保持 `Stream.empty`，仅在显式测试错误输出时注入流。
- **确定性时序**：`it.effect` 下覆盖 `timeoutOrElse` 优雅窗口时，先 `Effect.yieldNow` 再显式 `TestClock.adjust`；等待跨 fiber 队列或子进程结果时用 `TestClock.withLive` 包裹有限超时，防止失败时无限挂起。

检查报告中实际执行的文件、用例数和结果。涉及包间的运行时契约时，从消费方导入公开入口运行测试。desktop 不设自动化断言套件；用同构 Story、`pnpm ui:inspect` 与真实 Host 读回验证交互。对纯类型导出，运行消费包的 TypeScript 检查。
