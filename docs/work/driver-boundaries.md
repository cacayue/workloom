---
milestone: M1.10
feature: foundation
status: done
ref: https://github.com/cacayue/workloom/issues/689
---

# 驱动声明导入范围与原生请求失效 · 本地编号 2026122808

[P1.3](../plans/2026-12-27-architecture/migration.md)，基线 7901f2bb。保留注册、公开接口与旧历史，新增 Host 状态目录中的身份与绑定记录，不改主库格式、账号或授权模型。

## 验收标准

- [x] C14/C34：三驱动登录、探测、历史及绑定各自核验；实例替换不误续接，权限仍由 Host 判断。
- [x] A20：显式和缺省配置、无驱动、环境锁与掩码等价；旧前缀只精确去一次。

## 执行步骤（Tasks）

- [x] 调整驱动声明、历史解析与配置装配，完成隔离自验。
- [x] 独立验真 C14、C34 与 A20，按证据决定是否合回。

## 验收证据

2026-12-28 实施自验，基线 7901f2bb。本机资料目录 `~/.local/share/agent/artifacts/MyAgent/p13-689/`。使用非 Git 私有临时目录、空 HOME 和隔离数据库，未发送模型请求。

### 原生程序与合成历史

- `native.log`：真实 Host 逐实例刷新均 HTTP 200。Codex 0.180.0 未登录、error；Pi 认证 unknown、warning；Antigravity 未登录、warning。三者模型数均为 0。未验证真实账号登录成功、付费执行或原生答复结果。分叉能力声明仅 Codex 支持，Pi 与 Antigravity 不支持，未实测原生分叉。
- `candidate.log`：注册表连接原生 Codex thread/read（原工作目录已不存在）、Pi RPC（本地 JSONL），Antigravity 由本地读者读取合成 transcript。三条历史读回。Pi、Antigravity 错线程、目录、原生 ID 均拒绝。三个静态前缀分别剥离，双前缀只去一次，相似正文保留。
- `baseline.log` 对照：同一 ID 修改 binaryPath 为不存在的程序，旧版仍进入三种原生打开路径，Antigravity 还可导入旧历史。候选三者在 prepareEntry 返回 INSTANCE_MISMATCH，旧历史导入均为 null。作用域为本次 Host 观察到的替换；旧绑定行没有驱动、账号或代次，跨离线换号不能据此证明身份。缺失原生标识时不据名称找回。

### 受控 Host 与门禁

- `control.log`：已有受控驱动的 /status 成功；不支持、缺实例、非项目目录分别 400、409、400。超时后命令 409，重探后 200，两次执行均未进入提示队列。零驱动列表为空、命令 409。缺省解析读到 binaryPath，环境锁可见，掩码回填一致；真实 Host 缺旧值拒存 400。两代历史引用与相似正文分离。空、截断或异主绑定均拒读且拒覆盖。
- 首轮 check 类型检查发现旧前缀导出仍有消费者、文件常量误作类型；保留同源导出并修正导入。首轮测试 435/436，注册工厂的类型化配置调用受身份校验误伤，改在 Host 接纳实例时检查。`check3.log` 六项通过；`test2.log` 43 文件、436 项通过。取证脚本首轮服务调用和基线旧路径解析错误另存 first 日志。

### 27942a83 独验失败与重启修复

2026-12-28，独验 **FAIL**。Host 已经保存同名替换并重探，重启后 Pi RPC 仍恢复原 ID、导入 1 条，Antigravity 导入 5 条。不是离线换号；首版只在进程内保留失效决定。首败保存在本机 `~/.local/share/agent/artifacts/MyAgent/verify-689-27942/` 的 http.log、resume.log。

修复沿用 Host 独占状态目录，单独保存实例代次与本代线程、原生 ID 对，不变更主库或原设置格式。设置临时文件就绪后先原子替换代次记录，再发布设置；发布抛错时回滚，若两次改名之间进程退出则拒绝旧绑定。新建和分叉只登记到打开适配器时的代次。保留未替换实例的原生读法。

本机复验证据 `~/.local/share/agent/artifacts/MyAgent/p13-689/restart/`，使用私有临时目录与隔离 HOME：

- `http.log`：原探针 PATCH 和三驱动重探均为 200，重启前后三者旧历史导入均为 0，Pi 旧 ID 续接拒绝。原脚本对 null 读取 messages 的提示是探针显示错误，另用判空的 matrix.log 核对。
- `pi.log`、`matrix.log`：另从未触发替换的原始样本开始，仅通过 HTTP 修改配置。Pi 原 ID 可恢复，替换后重启拒绝；受控 ensureThread 建立新代样本，原生 Pi RPC 重启读回 new-local 并恢复同一 ID。显示名变化保留新绑定，再次替换或删除再加均拒绝前代。未替换 Codex 保持可读，Antigravity 替换前 5 条、替换后拒读。受控模拟设置改名失败后，本代仍可读、旧代仍拒绝。
- `native.log`、`control.log`：空账号探测、命令超时与重探、零驱动、环境锁和掩码行为与首轮一致。未调用付费模型。
- `check.log` 六项通过。默认并发两次全套均 435/436，脚本缓存属性 P15 在 5000 ms 超时（test.log、test2.log）。P15 单跑 4/4，原预算下 `pnpm test --maxWorkers=3` 43 文件 436/436（p15.log、test-workers3.log）。默认并发未通过。

### 448e376a 独验失败与损坏设置恢复

2026-12-28，独验 **FAIL**。显式 Codex 程序路径 → 设置损坏 → 重载 → 确认重置 → 未刷新直接重启，错误导入 1 条；正常切回为 0。首败与对照在本机 `~/.local/share/agent/artifacts/MyAgent/verify-689-448e376a/` 的 reset-alt.log、normal-alt.log、reverse-alt.log。原失效记录跨重启有效，但比较时错误地使用了损坏后的默认值。

Host 现在以最后有效的实例启动配置为依据。状态目录的 provider-identities.json 仅保存实例名、随机盐和比较摘要。损坏时注册表对外为空，不把回退值当作有效身份，也不清除原适配器的绑定。有效重载、保存和启动在开放驱动前核对身份；首次启动已损坏且无历史依据时，重置不能接管旧绑定。

复验目录 `~/.local/share/agent/artifacts/MyAgent/p13-689/corruption/`。真实 Host，隔离 HOME、设置、数据库及合成历史。以下条数顺序为 Pi、Antigravity、Codex：

- final-reset、final-normal、final-patch、final-restart-reset、final-cold 日志：重置后直接重启均为 0/0/0。PATCH 发现损坏返回 409，损坏期可见实例为 0。
- final-same、final-different：连续经历非法 JSON 和部分损坏，恢复原配置为 1/5/1，仅更换 Codex 程序路径为 1/5/0。offline-same、offline-change：损坏时关闭 Host，手动修复文件再启动，结果相同。
- final-new：受控建立新代 Pi 样本，重复损坏后恢复原配置，原生 Pi RPC 读回 new-local 并续接同一 ID。此探针的 Antigravity 已在准备阶段替换，脚本对 null 取 messages；该驱动的正反例以 HTTP 导入记录为准。
- final-control、final-native：命令拒绝、超时重探、零驱动、环境锁、掩码回填与空账号探测保持原结果。
- check.log 六项通过；test.log（3 workers）和 default-test.log（默认并发）均为 43 文件、436 项通过。

### 662255db 独验失败与有效身份双向比较

2026-12-28 独验 **FAIL**。默认 Codex 改为显式启用且无覆盖，重启可导入 1 条；切回默认却变为 0 条。身份记录改名抛错时 PATCH 500，磁盘已变而运行中仍是旧值。首败见本机 `~/.local/share/agent/artifacts/MyAgent/verify-689-662255db/` 下 switch-bare、switch-bareback、fail 日志。

沿用显式配置摘要格式。注册表与恢复逻辑共用默认实例解析，空配置在比较两侧都展开，禁用占位不接管已删除实例。连续重载后还核对缓存适配器代次。保存时先暂存绑定失效，再改名身份记录，最后发布设置；失败时只恢复受影响的代次，进程中断则优先拒绝旧绑定。

本机 `~/.local/share/agent/artifacts/MyAgent/p13-689/effective/`，独立临时 HOME、真实 Host、合成历史：

- switch-bare、switch-bareback、legacy-bare：显式无覆盖、切回默认、读取 662255db 写出的旧记录后切回默认，Codex 各导入 1 条。live 同进程往返 1 条，连续重载删除再加回为 0；drop-bare 真删除再加回重启也为 0。
- window-replace、delete-old、compare-reset、repair-same、repair-different 导入数依次为 0/0/1、0/5/1、0/0/0、1/5/1、1/5/0（Pi、Antigravity、Codex）。new-stage-pi 中受控新代样本恢复后 Pi RPC 续接成功。
- window-fail、compare-fail 分别注入身份记录和设置改名失败，均 500，重启原配置可读 1/5/1。retry-fail 读回原设置和原身份记录，撤除故障再保存 200，切回默认后重启 0/0/0。window-crash、interruption-crash 在两处强制退出 77，重启 0/0/0 和 0/5/1；后一组仅 Pi 发生变更。
- check.log 首次 knip 发现旧导出已无生产调用，撤除后 check2.log 六项通过。test.log 默认并发 435/436，P15 脚本缓存属性测试 5000 ms 超时。原预算 pnpm test --maxWorkers=3 通过 43 文件 436 项（test3.log）。

### 最终独立复验 · 240715e4

真实 Host、隔离 HOME 与合成历史复验通过。Codex 显式无覆盖切回默认仍导入 1 条，真实删除重加拒绝旧绑定。损坏后恢复原配置时 Pi、Antigravity、Codex 分别导入 1、5、1 条，仅更换 Codex 路径后为 1、5、0。身份记录或设置发布失败均返回 500，磁盘及运行时保留原值，重试 200。两次发布间中断仅使受影响实例的旧绑定失效。Pi 新代受控登记后原生 RPC 续接成功。登录仅核空账号状态，未覆盖真人登录及付费执行。证据：本机 `~/.local/share/agent/artifacts/MyAgent/verify-689-240715e4/`。
