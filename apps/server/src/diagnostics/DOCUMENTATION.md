# 会话同步诊断：采集与留存

## Desktop 如何接线

从 `@workloom/contracts` 导入 `SESSION_DIAGNOSTIC_CONNECTION_QUERY`（`connectionId`）、`sessionDiagnosticIdSchema`（小写 UUIDv4）、`sessionDiagnosticPointSchema` 和 `SessionDiagnosticStreamPoint`。每次创建线程 EventSource 时生成新的随机 `connectionId`，作为可选查询键发送；重连时照常传原 `afterSeq`。缺失、非法或重复的连接键不影响订阅，Host 将其记录为未配对。诊断不覆盖线程索引流。

Desktop 每次线程订阅会话生成随机 `streamId`，一次会话内换连接但保留该 `streamId`，切线程时重新生成。Host 每次接受订阅生成自己的 `streamId`。不同来源的 `streamId` 与 `incidentId` 不可直接配对。仅同一个 `connectionId` 且两侧各有唯一归属才可关联；遇到重复连接键不能据此判因。诊断 ID 不能复用业务 ID，也不授予权限。

Renderer 仅上报严格 Point，使用 `source: "desktop"` 的事件组。主进程校验来源、大小、`sessionDiagnosticPointSchema` 和 source 后调用 recorder；不要把原始 frame、Error、URL 或业务对象交给 recorder。可选字段无值时省略。收到流失败、快照失败等有明确证据的故障用 `fault`；正常切换及取消不触发故障。收到快照、sync.ready、核对请求、恢复可操作分别记为 `snapshot_returned`、`sync_ready`、`requests_checked`、`operable`，只有最后一步标记 `finish`。事件契约不控制审批或重发。

## Node 包装与生命周期

Electron 主进程可直接 bundle [recorder.ts](recorder.ts) 的 `createSessionDiagnosticRecorder({ stateDir, source: "desktop", build })`。`build` 是 `{kind:"development"}`、`{kind:"release",id:<构建 UUIDv4>}` 或 `{kind:"unknown"}`；通常使用还在运行的 Host 安装包构建标识。Worker 入口内嵌在 Node bundle，不需要第二个文件、ASAR 解包路径或历史 A2 Worker；Node/Electron 主进程专用，esbuild 使用 `platform: "node"`，不要为序列化的自包含入口启用 `keepNames` 或注入外部运行时 helper。

- `record(point, "observe")`（默认）保留前 60 秒的有界前情；`fault` 提交首错与该流前情，并生成本端故障 ID（也可由调用方提供独立随机 ID）。活动故障随再次观察到的故障延长，连续 60 秒没有故障会结束活动标记。
- `finish` 显式进入 30 秒后续采样。之后的普通点不必传旧 `incidentId`；后续新故障由新的故障 ID 标记。只有需要跨本端 `streamId` 显式关联时才在点上携带 `incidentId`。
- `persist` 留下正常关闭等低频边界及该流剩余前情，不自行定性为故障。前情最多 4096 条、1 MiB；写队列含 Worker 在途批次最多 1 MiB。满载优先保留首错；若队列剩余全部是高优先级记录，仍可能丢失。
- `status()` 返回进程内状态、积压和丢失计数；不可写时状态为 `unavailable`，不会有新的磁盘检查点。正常退出应 `await stop()`（幂等，最多等 1 秒），提交 `capture_stop` 后收尾；硬崩溃、不可写或超时不能保证末尾完整。Host 在 HTTP 传输 Scope 中先记关闭，再停止 recorder。

Desktop 和 Host 默认开启本地脱敏采集；不依赖 A2 开关。每次启动只建一个 Host recorder，Desktop 主进程同样每来源只建一个。有效 `stateDir` 为 `resolve(WORKLOOM_STATE_DIR ?? join(WORKLOOM_HOME, "state"))`。

## CLI 与获权查询怎样读回

从 `<stateDir>/diagnostics/{host,desktop}/<UTC 毫秒>-<generation UUID>-<序号>.jsonl` 读 UTF-8 JSONL。来源目录权限 0700，分段文件 0600；每段 ≤ 256 KiB。每来源独立轮转，容量 10 MiB、年龄 7 天先到先清。启动、轮转和周期检查会清理；进程关闭时没有常驻清理服务。读取无需启动 Host。

每行含换行最多 `SESSION_DIAGNOSTIC_MAX_EVENT_BYTES`（4096）；先读 `schemaVersion`（当前为 1），再用 `sessionDiagnosticEventSchema` 解码，核对 `point.source` 与来源目录。未知版本、无完整末行、坏行、缺来源各报缺口。以 `(point.source, generation, eventId)` 去重；同代按 `ordinal` 排序，不能用写入行序（首错可能先于前情落盘），不能跨进程相减 `monotonicMs`。健康前情可能没触发落盘，因此 ordinal 有空洞本身不是失败。若从保留材料可见旧代启动或检查点、随后新代启动且旧代未见 `capture_stop`，只报告旧代未闭合；可能是崩溃、记录失败或留存裁剪，不能猜具体原因。

Host 的 `host_ready` / `host_delivery` 表示向 Node 响应写入，不能证明桌面收到或已应用。仅明确的 `host_close.reason=buffer_limit|queue_limit` 是 Host 因积压主动关闭；`peer_closed` 不说明对端为何关闭，`shutdown`、`read_invalidated` 与 `access_revoked` 单列。读取失效也可能来自工作区变更，不能单凭它断言撤权。回放区间为 `(afterSeq, throughSeq]`；聚合 `combinedFromSeq/combinedThroughSeq` 是该采样桶最后一次实际合并的序号范围，不代表整桶连续。Host 和 Desktop 不写线程、命令、Run、Attempt 等业务 ID。

Host 传输提供内部 `diagnosticAssociationsForThread(threadId)`：最多保存 4096 条关联，关闭后最多 1 小时，重启清空；返回该线程的 `{streamId, connectionId: string | undefined}[]` 副本，不查询磁盘、不授权、不写业务数据。在线查询先核对调用身份与对象权限，优先按 Host `streamId` 筛选；只有连接唯一、且没有冲突证据时才向 Desktop 关联。没有依据返回缺口，不用时间相近替代。本机 CLI 只消费离线诊断记录，不依赖该关联。

## 出现断线后怎样查询

默认无需配置。要停用两端采集和诊断 MCP 工具，在启动前设置 `WORKLOOM_SESSION_DIAGNOSTICS=0` 并完全重启应用。取消该变量后重启即可恢复。停用不删除已有记录，也不能补录停用期间的故障。与应用使用相同的 `WORKLOOM_HOME` 和 `WORKLOOM_STATE_DIR`。开发桌面默认目录与安装版不同，查询开发数据时显式指定开发目录。不要把同一目录同时交给多个写入实例。

在仓库根目录运行以下命令。非稳定安装候选可改用应用目录下的 `workloom-doctor`。Host 已退出时仍可读取，不会重启桌面。需要管道处理时直接用 Node 入口，避免包管理器附加输出。

```sh
node apps/server/scripts/doctor.mts status
node apps/server/scripts/doctor.mts incidents --since 30m --limit 20 --json
node apps/server/scripts/doctor.mts inspect "$incident_id"
node apps/server/scripts/doctor.mts export "$incident_id" --output incident.json
node apps/server/scripts/doctor.mts inspect --input incident.json --json
```

`incidents` 返回最新在前的故障清单，`nextCursor` 传给下一页的 `--cursor`。时间范围支持 m、h、d 或带时区的 `--from` 与 `--until`。需要固定分页窗口时使用绝对时间。仅导出所选故障，诊断标识重新编号，保留时序，文件已存在时报错。导出材料不含原始会话内容，但仍应在授权范围内分享。

`gaps` 表示读取或配对缺口；`unverified` 是即使读完这些记录也不能确认的事实。相同连接标识只用于关联两端，不能把 Host 关闭原因推定为桌面错误的根因。桌面恢复不证明消息完整或审批成功。业务结果按当前权限回查原运行与请求。

退出码：0 查询完成，2 参数错误，3 权限拒绝，4 记录不全、游标或目标不可用，5 读写失败。4 仍可能有有效 JSON。status 的时间和丢弃数来自历史检查点，不是实时服务健康。若没有新记录，先确认开关、实例目录和最后写入时间。

## Agent 查询

启用采集后，使用当前活动 MCP 会话调用 `diagnostics_status({})`、`diagnostics_list_incidents({limit:20})` 和 `diagnostics_inspect_incident({id,offset:0})`。每次只核对当前线程，详情按 nextOffset 每页最多 50 条。Host 重启或连接映射过期后没有依据就返回缺口，不按相近时间猜测归属。不要从 Shell 代用本机身份；需要离线协作时，请用户提供获准的脱敏文件。
