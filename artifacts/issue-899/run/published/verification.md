# #899 对话目录悬停：独立验收

候选：`912e43439daf294acdc3d7ebdab89856e11db77c`（`fix/issue-899-outline-hover`）。验收时间：2027-01-02 09:35 起，Asia/Shanghai。

## 真实 Host 与隔离数据

源码 Host 和正式 Desktop 工作台分别使用独立端口 38999、35999；两端 `/healthz` 均为 200，build 同为 `dev-7319e49e-9ad1-4de2-a49b-b00dc36cafe8`，instance 同为 `7319e49e-9ad1-4de2-a49b-b00dc36cafe8`。Host 由候选源码启动，Desktop 使用该候选的 Vite 正式路由及同一 Host 代理。隔离库的 35 条迁移名称与候选 35 个迁移目录逐项一致。

在新隔离 HOME、状态库和浏览器上下文中，使用仓库现有 `fakeProvider` 注入真实 Host，通过工作台以只读权限创建合成线程 `ddf3bf73-fdce-4b4c-b7f9-7748e0fa7832`。同一隔离库读回 6 条输入、6 个 `succeeded` Run 和 6 条回答。浏览器为 Chrome 159.0.8154.112 headless；不是 Electron 实机，受控回答也不代表真实模型能力。

## 4A 场景：PASS

| 视口 | 刻度放大：悬停前 → 悬停后 | 目录与正文结果 |
| --- | --- | --- |
| 400 × 900 | 6 × 2 → 12 × 3 px | 悬停展开、移入保持、移出关闭；固定后移出保持；预览和固定状态均可 Esc 收起；刻度回第 1 轮、目录跳第 3 轮，浮层收起；正文可选取和填写草稿。 |
| 787 × 900 | 12 × 2 → 24 × 3 px | 同上；第 3 轮正文可选取，草稿可填写。 |
| 1100 × 900 | 14 × 2 → 28 × 3 px | 同上；第 3 轮正文可选取，草稿可填写。 |
| 1440 × 900 | 14 × 2 → 28 × 3 px | 同上；第 3 轮正文可选取，草稿可填写。 |

四档均有 6 个刻度。目录预览用 Chrome 鼠标指针操作从入口移入第 3 轮，再移到正文外侧，分别读回目录存在和消失；固定后移出仍存在。第 1 刻度跳转后阅读视口 `scrollTop` 为 20，第 3 轮目录项跳转后 400 px 为 646，其余为 590，目标第 3 轮显示在阅读区顶部附近。400 px 选中文字“用于阅读、选区和跳转的”，点击选区复制后剪贴板读回同文；草稿输入后清空，未发送。

另在 1440 px 收起会话侧栏，获得宽余阅读空间：鼠标从预览入口移入目录后列表保持，移出后关闭；再次打开并固定，选择第 3 轮后目录仍展开，目标正文显示在阅读区，Esc 收起。目视检查了 400 px 预览、选区及 1440 px 宽余空间固定跳转画面。

## 候选门禁：指定 CPU 复验 PASS，保留此前失败

在隔离副本检出同一候选，执行 `pnpm run verify`，未调整测试超时或测试内容。

- 首次与 4A 并行：退出码 1。六项检查 `gov:all`、`lint`、`check:knip`、`typecheck`、`build`、`storybook:build` 均通过；Vitest 43 个文件中 42 通过、1 失败，434 项中 433 通过、1 失败。`scripts/__tests__/cache-properties.test.mts:70` 的 P15 `incremental diagnostics match full checks through edits` 在默认 5000 ms 超时，报告耗时 5202 ms。
- 4A 完成、隔离 Host 和 Desktop 退出后，在同一候选副本原样执行 `pnpm run verify`：退出码 1。六项检查再次通过；Vitest 仍为 42 个文件通过、1 个失败，433 项通过、1 项失败，同一 P15 在默认 5000 ms 超时，报告耗时 5755 ms。

- 指定 CPU 复验（2027-01-02 09:42–09:44，Asia/Shanghai）：在同一候选副本执行 `taskset -c 0-5 pnpm run verify`，退出码 0；六项检查全部通过，Vitest 43 个文件、434 项全部通过。未修改测试配置或超时。

候选完整门禁在 CPU 0–5 亲和性条件下通过；此前两次无该亲和性限制的执行均在 P15 超时，不能仅凭这次通过确定超时根因。合并树额外检查由用户负责。

## 证据与边界

本机隔离临时目录为 `/home/cacayue/.cache/agent/Workloom/issue-899-verify-912e43439/`：`journey.log` 为四档量测和交互读回，`wide.log` 为宽余空间及选区复制读回；`400-preview.png`、`400-selection.png`、`wide-pinned-jump.png` 为已目视检查的画面，其他各宽度画面在同目录；`verify.log` 和 `verify-rerun.log` 分别保留首次门禁与原样复验完整输出，`verify-taskset.log` 保留指定 CPU 复验完整输出。这些临时资料只在本机，未作为随仓附件；报告中的测量和结果可独立阅读。

未运行 `journey-preflight` 脚本；本次用独立浏览器上下文、Host 与 Desktop 健康标识、隔离库读回核对本场条件，不对该脚本的双上下文预检、迟到流或重开旅程作通过判断。隔离 Host 和 Desktop 已退出。本结论不包含 Electron 实机、人工 UI 签字或合并树检查。
