# 一、先把长期目标变成可比较的数字

[总计划](PLAN.md) · [验收判据](04-acceptance.md)

## 现有样本只能定预算

2026-12-15 本机 Linux 采样，单位 MiB。PSS 按比例分摊共享驻留页。以下为同一时刻的不同进程集合，不是同负载长跑。

| 实测对象 | PSS | 能说明什么 |
|---|---:|---|
| 使用中的 T3 客户端与后台 | 1,862.05 | 取 1/5 为 372.41，计划向下取整为 372 |
| Workloom 1.6.2 安装版，Xvfb 空白配置 | 347.35 | 距整数目标仅 24.65；不能推断双任务达标 |
| 其中打包 Host / 其余桌面进程 | 76.17 / 271.18 | 两项已包含于上一行，不能再相加 |
| M1.7 源码 Host，单次任务结束后 | 141.63 | 独立实例，无桌面，不能与上面拼成整机基准 |

诊断预算建议先按壳层及辅助进程 165、渲染 90、Host 80、活跃内容与缓存增量 25、余量 12 分配，总计 372。前三项取空闲时的互斥进程组，25 是同一批进程从空闲到工作时的增量，不与工作态 PSS 重复相加。允许各项互借，以应用总量与体验判定。

## 三个对照对象

同一台机器按相同顺序执行同一工作清单，分别记录 T3、优化前 Workloom 打包版、候选打包版。T3 定比例，旧 Workloom 定交互基线。记录版本、提交、构建标识、系统、窗口尺寸、缩放、GPU 模式、Provider、模型、工作树和数据规模。使用隔离配置与等量脱敏资料；不混用一个空白虚拟显示和一个长期使用的真实桌面。无法匹配的条件单列，不能宣称同负载达标。

- 每 5 秒读取一次各 PID 的 `smaps_rollup`，按 PID 和启动时间去重，先求同一时刻应用 PSS 之和，再对等间隔序列取 P95。切换和任务完成前后的额外采样只用于定位峰值，不混入分位数。另列 SwapPss、CPU 和磁盘读量。采样缺口、漏进程或重启须标出，不能记作零。
- 应用本体包括主进程、渲染、GPU、辅助服务、Host 与代其工作的常驻组件。真实 Provider CLI、MCP 工具和构建服务另列，按实际职责在两端一致归类；另报应用加外部任务的总 PSS。文件缓存、内存盘和 cgroup 记账作解释，不再叠加到 PSS。
- 分开记录空白稳定、长历史切换、两路输出加等待、任务后静置四段。先做一轮短对照，观察哪个动作抬高峰值，哪个动作结束后不回落。诊断采样与正式计分分开，不把调试工具开销混入结果。

## 用现象决定下一步

| 观察结果 | 首选动作 |
|---|---|
| 打开长线程、派发或重连时 Host 突增 | 分开测 SQLite 行数、原生历史响应体、投影和序列化，进入第二阶段 |
| 切过许多会话后渲染进程不回落 | 检查仍被引用的视图、详情和预取，进入第三阶段 |
| 输出越长，绘制或事件处理越慢 | 对齐 Host 发帧与前端绘制时间，定位重复处理 |
| 只有外部任务或文件缓存增长 | 记录归属与生命周期，不以降低客户端功能解决外部成本 |

## F7-A：复测入口

在仓库根运行。需要 Linux cgroup v2、用户 systemd、可读取受测 PID 的 procfs，以及本仓 Node.js、依赖和打包环境。下列两条是**诊断**；不要把源码 Host 和安装版桌面相加。先读[当次结果与缺口](../../work/m1.8-f7-a-desktop-memory.md)。

```sh
export TMPDIR="$(mktemp -d /var/tmp/f7a.XXXXXXXX)"
P=docs/plans/2026-12-15-desktop-memory
pnpm desktop:unpacked
xvfb-run -a -s '-screen 0 1440x900x24' node "$P/desktop.mjs" .local/desktop/1.6.2/linux-unpacked/workloom
node "$P/replay.mjs"
```

- [打包桌面](desktop.mjs)：必须能正常启动 Chromium 沙箱。若本机只允许已安装的包，另用已获准的安装路径（本次为 `/opt/Workloom/workloom`）单测，注明其 build。先测空白，再退出、填充独立库、重开；启动间不连续。桌面默认 GPU、Xvfb、英文，CDP 做 4A 观察；不用于正式计分。
- [源码回放](replay.mjs)：使用同一源码构建的 Desktop、Vite 预览代理、独立沙箱 Chrome 和[源码 Host](replay-host.mjs)，只计 Host scope。回环接口启动 A/B/C，A、B 分项目和工作树，C 无项目；仓内 Provider 驱动每 500 ms 更新一次，最多 96 次，C 提出一次审批。浏览器、预览代理和两条额外 SSE 读端均在计量范围外，Host 内驱动和推送成本在内。
- 两者首行打印独立目录。只在该目录核对 SQLite；不提交数据库。共用[诊断资料](history.mjs)：Alpha、Beta 各 500 条，Alpha-000 有 1,000 条输入及对应完成记录，其他各 1 条；Markdown 含 diff 围栏，没有原生回答、工具、图片或真实变更。空白、历史、并发、静置每个实测段至少 30 秒。安装版没有并发段，源码 Host 没有空白段。transition 仅隔开准备、审批、停止与重开，不计为观察段。

### 怎样复核同一次动作

1. 两端都跑[同一阅读路径](reading.mjs)。在 Alpha-000 写草稿，从底部上滚 1,700 px，单切经 Beta-000 返回；重新定位后多切经 Beta-000 和 Alpha-001～012 返回。每次点击后等 2 秒。对照 `single`、`multi` 各自的 `before`、`return` 截图与 `reading.jsonl`。mounted 是 DOM 中实际挂载的 Run 前缀，node 是同一页面内 Alpha 阅读容器的对象编号；first 是与阅读区相交的首个 Run，offsetTop 是其顶部减阅读区顶部（CSS px，负值表示上部被裁）。不能拿首个完整可见的段落替代它。
2. 仅在隔离诊断页面短时观测 Map 操作，结束恢复原方法。按 [thread-view](../../../apps/desktop/src/features/thread/thread-store.ts) 的实际键记录目标的插入、删除与是否在缓存；按[阅读状态](../../../apps/desktop/src/features/thread/viewport-scroll-store.ts)记录目标锚点的 save/read、偏移和跟底标志（事件时间为 Unix ms）。save 包括复制 Map 时的同值写入，read 不能单独证明滚动成功。对比离开前的值、回来时首次读取和最终 DOM。无记录或探针不识别时标未知；DOM 消失不等于缓存淘汰。该观测会影响耗时和内存，不用于正式计分。
3. `actions.jsonl` 以启动回执 Run ID 关联 SQLite 和 Host SSE。window-start 须三路 running 且仅 C 等待，随后 4 秒内 A/B 各收到至少两次连续 live.message，才进入 active。seq 为回放正文中的更新序号，at 为采集端接收时间。约每秒复核同一组 Run、C 等待和双路新鲜度（各自最近帧不足 1.5 秒），断流或失去等待则中止，不采用该段。按 stop-click、stop-dispatched、对应取消 HTTP、stopped、after-stop 核对紧邻点击的 A/B 序号及时间；C 另行取消。最后比对终态与重开内容。

### 同负载短对照（另需隔离实例和真实调用授权）

三组各建一份清单：记录版本、提交、build、系统/显示器、GPU 模式、窗口/缩放、Provider/模型、工作树、历史分布、计划与实际输出量、动作时刻和失败项。按[正式负载](04-acceptance.md#工作负载与时长)经原生入口准备等量资料。在同机逐组执行，不开 CDP 或 DevTools，使用同一显示环境和独立空配置。只对本轮专用 `f7a-*.scope` 取数，勿指向正在使用的桌面。可用 `systemd-run --user --scope --unit=f7a-base.scope --` 作已隔离启动命令的前缀；这本身**不隔离用户数据**。

T3 隔离预检：本地[参考版本](../../../Reference/catalog/agent-runtimes/t3code/README.md)把后端数据、Electron 配置与 Linux 协议注册分开。只设 T3CODE_HOME 不够。先由环境负责人确认目标包、独立用户会话或等效隔离、全新 HOME、T3CODE_HOME、XDG 配置/数据/运行目录、显示与会话总线；须验证独立单例锁、后端端口、scope、沙箱和无共享凭据。未经确认不开第二个用户桌面，不调用现有 CLI 或 URL 启动器做探测。

1. 在采集端准备本地 JSON，如 `{"scope":"f7a-base.scope","desktop":"/opt/Workloom/workloom","external":[]}`。desktop 是实际可执行文件。Workloom 内置 Host 用 `--desktop-host` 识别；其他宿主在 `host` 填能唯一识别其后台的完整 argv 项。按职责在 `external` 列本 scope 内专属外部可执行文件绝对路径；不能把共用的 Node 整体列为外部。额外专用外部 scope 可用 `externalScopes` 数组列出。必须核对实测 PID、角色与进程清单，特别是移到其他 slice 的 Provider/MCP；不能完整纳入时记缺口。不要把有私密参数的清单入库。
2. 在另一终端运行 `node "$P/capture.mjs" "$TMPDIR/base.json" blank > "$TMPDIR/base.jsonl"`。从空白稳定开始，依次输入阶段名并回车；`transition` 标准备或处理，`history` 做上面的 13 次跨线程切换，`active` 只从 A/B 确认并发输出且 C 待处理开始，处理 C 前切回 transition，停止 A 确认 B 继续，全部终态后输入 `rest`，末尾 `end`。短测各观察段至少 30 秒、切换间隔 2 秒；切换及终态前后输入 `peak` 加采。未完成的段不填数。空白和已预置资料若需分次启动，分别保存文件，不拼接全程。
3. [采集器](capture.mjs)输出每行一个 JSON。start 给出时基、本体和外部 scope 清单、外部可执行文件数量及必需角色。ms 是相对起点，duration 是采样耗时。每个 PID 的 start 为启动 tick；pss、swap 是 KiB，cpuTicks 与 readBytes 为累计值，按同一 PID + start 取差，CPU 秒数除以 ticksPerSecond。app 是同一时刻应用 PSS 之和，total 包含外部，差值即外部账。summary 中 n 只计有效 grid，P95 用最近秩；mark 只参与 peakWithMarks，缺失分组为 null。errors、gap、重启和无法归类的进程需逐条复核，残余有效样本仅作诊断。
4. 逐点用 members 对 processes 查漏。scope、ppid、basis 给出脱敏归属；external-exe 序号从 0 开始，原配置只在隔离环境复核。entered/left 是相邻完整清单按角色、scope、PID、启动 tick 的差集，首次为起始清单；增减或替换都标缺口，不自动判作崩溃。采样前后复核成员及其 scope，并对每个线程查直接子 PID；outside 表示不在末次清单内，可能已退出或在组外。未知、缺必要角色、漏计或成员变化的点不填总值。5 秒间隙内已退出、已脱离父进程或由其他服务代启的任务仍需按启动记录与专属 scope 补核。
