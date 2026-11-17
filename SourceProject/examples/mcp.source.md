# 项目 MCP 配置

此目录维护可随仓库迁移的客户端原生配置，跟踪 Task #360。当前路径/初始化修订为 `v4-portable-worktree-init-20261024`；此前服务启用与权限合同保留。当前合同为 `.pi/plan/启用-dbhub-与-vue-agent-mcp-受限数据库访问-监听器修复和构建链升级-20261021-1357.md`，有效修订 `amend2-public-schema-ddl-20261021`（承接 amend1 PUBLIC TEMP）。不生成集中配置，不修改全局模型设置。

## 客户端入口

- **PI-Desktop**：从当前 worktree 打开项目，重载后读取 `.agents/servers/*.json`；Vue 已迁入启用目录，DBHub 保留在 `optional-servers/`。当前会话未热加载新服务，桌面调用待重载后验收。
- **Codex Desktop**：信任当前项目并重新打开会话，读取 `.codex/config.toml`。Vue 已设为 enabled；已有 `magic` 保留，DBHub 与旧 `postgres-mcp` 保持禁用。`PROJECT-NATIVE MCP` 尾部块手工维护，同步器完整保留该块。
- **DSH**：沿用已有 `web` profile 和全局模型，以项目 overlay 启动：

```bash
dsh --profile web --patch "$PWD/.agents/mcp/dsh.patch.yml"
```

DSH 不自动发现 overlay。Vue 已纳入默认 `dsh.patch.yml`，重复可选 Vue overlay 已移除。DBHub 通过自身全部验收前，禁止加载 `dsh.dbhub.patch.yml`。

### OpenPencil Desktop

Codex 和 PI-Desktop 使用官方 `openpencil-mcp` 桥接当前桌面实例。启动桌面版，确保宿主 PATH 可找到该命令，重开可信项目会话。桥接器会从桌面版的本机发现文件读取当前凭据。调用 `list_documents` 核对目标文档和页面后再编辑。

Linux 上，桌面和桥接器必须使用相同的 `XDG_RUNTIME_DIR`：存在该变量时，发现文件位于 `$XDG_RUNTIME_DIR/openpencil/mcp.json`；缺失时回退到 `~/.openpencil/mcp.json`。Codex 项目原生段通过 `env_vars = ["XDG_RUNTIME_DIR"]` 显式传递父进程环境。保留此项；`sync-mcp.mjs` 会完整保留原生段。不要将发现文件、socket 或 token 复制进项目，也不要在共享配置中写死用户运行目录。

若桌面已打开文档仍报未连接，先核对 Codex 父进程与 MCP 子进程是否都收到该变量，再核对发现文件位置。父进程也缺少变量时，从同一已登录的桌面环境重开 Codex；仅配置 `env_vars` 无法生成父进程中不存在的值。修改配置后重载 MCP 或重开项目会话，再用宿主的 `list_documents` 验收；配置检查或工具列表显示 ready 不能替代文档调用成功。

支持 Streamable HTTP 的客户端也可直连 `http://127.0.0.1:7600/mcp`，通过客户端安全存储传入当前 Bearer token。无凭据请求返回 401。文件模式可用 `openpencil info candidate.fig` 检查已保存的设计。

### 历史 Pen Desktop（pencil）

跟踪 [#494](https://github.com/66cafe/66cafe_development/issues/494) 的设计工具接入准备。Codex 在 `.codex/config.toml` 原生区默认禁用旧 `pencil`，保留 `start-server.sh pencil`，以 `--app desktop` 连接当前运行的 Pen；PI-Desktop 已迁移到 OpenPencil，DSH 本轮未配置。

先启动 Pen Linux AppImage 并打开目标 `.pen`。启动器动态定位唯一 `/tmp/.mount_Pen-*/resources/app.asar.unpacked/out/mcp-server-linux-x64`，不保存随机挂载路径；没有实例或发现多个候选时退出 78。自动发现还通过 Linux `findmnt` 确认只读 Pen AppImage 挂载属于当前用户；缺工具或挂载不符时拒绝启动，避免执行临时目录中的伪造程序。其他安装方式或多实例可由客户端环境变量 `PEN_MCP_SERVER` 指定自己信任的 MCP 可执行文件，路径只留在本机运行环境，不写回共享配置。Pen 原生二进制不要求 Node；其他服务的前置保持。

重新打开可信的 Codex 项目会话，或在 PI-Desktop 重载项目；确认 `pencil` 工具出现后，用 `get_app_state` 核对文档再编辑。项目配置、只读协议握手、宿主实际加载和设计额度分别验证；这里不启用 `spawn_agents`，也不修改模型提供方。Pen 中选择 magpie 的独立模型设置仍沿桌面端 Agents 入口。

复核命令：`python3 -B .agents/mcp/test_config.py`、`python3 -B .agents/mcp/validate-config.py --project`、`node scripts/sync-mcp.mjs --check`。本轮实际连接结果与未完成项保存在 `.gos/runs/rd/wechat-auth-foundation-494/pen-mcp-20261111/` 并同步原 Issue；配置存在不代表当前宿主已热加载。

## 新机器 / 新 worktree 初始化

首轮支持 Linux/bash。准备 Git、Python >=3.11、Node >=24（含 npm/npx）和 `src/web/package.json` 指定的 pnpm；GUI PATH 缺少 Node 时，沿用启动器对本机 NVM Node 24 的发现。基础工具安装由机器管理者负责，不调用 sudo、不修改系统或全局模型配置。

从当前工作树根目录或任意子目录执行：

```bash
bash "$(git rev-parse --show-toplevel)/.agents/mcp/setup.sh" --install
bash "$(git rev-parse --show-toplevel)/.agents/mcp/setup.sh" --check
```

- 默认/`--check`：检查本机前置、完整 TOML/JSON、路径可移植性、配置同步和 Vue 依赖版本；不下载、不启动服务。
- `--install`：依赖缺失时复用 `pnpm -C src/web install --frozen-lockfile`，再准备固定 Chrome/Vue MCP 包。缓存可复用；下载/安装失败返回非零。不会生成或改写受 Git 管理的客户端配置，不自动启用 DBHub。
- `READY` 仅表示本地依赖/配置检查通过。Chrome 浏览器及系统依赖、HTTP 服务、网络/认证、Vue 应用实例与各 Desktop 实际调用需分别验收。magic 保持既有配置，未纳入本次固定版本原生启动器。
- DBHub 保持 Codex 禁用、PI 可选、DSH 可选 overlay。手工启动需要 `DBHUB_AUTH` 环境变量，以及 `.config/integrations.json` 的 `environments.local.variables.DBHUB_CONFIG_FILE` 指向的 owner-only 原生配置；缺失时退出 78，不连接数据库。初始化不准备或修改数据库。

### 路径合同

共享配置中禁止开发者主目录、固定 worktree 和任务专用目录的绝对路径。系统程序路径与运行时计算出的绝对路径不受此限制。

本地 MCP 使用 `bash -c` 从会话目录执行 `git rev-parse --show-toplevel`，然后调用该树的 `.agents/mcp/start-server.sh`。脚本再按自身位置切到根目录；不回退到兄弟工作树。缺本地脚本时明确失败。

- Codex：省略 `cwd`；本机 CLI 的根/子目录假 MCP 探针已验证。信任当前项目后再启动会话。不能把 `cwd = ".."` 假定为相对于 `.codex/`。
- PI-Desktop：从当前 worktree 打开项目；使用宿主提供的工作区目录。公开实现按工作区隔离 stdio 连接，安装版本与 Desktop 实际调用仍需验收。
- DSH：在当前工作树内启动，overlay 使用 `cwd: .`，入口再找 Git 根。`--patch` 路径在调用时计算：

```bash
dsh --profile web --patch "$(git rev-parse --show-toplevel)/.agents/mcp/dsh.patch.yml"
```

若某 Desktop 实际将 MCP 目录设为工作树之外（例如 `/`），Git 找根会失败。先验证该宿主的受支持启动覆盖入口，再考虑被 Git 忽略的本机运行配置；不要把本机绝对路径写回共享 TOML。本轮未引入未经验证的 Desktop 路径覆盖机制。

### 任务文件访问目录

Chrome `--workspace` 是文件访问允许目录，**不会自动创建报告，也不是默认输出目录**。保留为显式启动参数，路径相对于当前工作树根目录：

```bash
mkdir -p test-reports/my-task
bash .agents/mcp/start-server.sh chrome-devtools --workspace test-reports/my-task
```

如需在客户端会话中使用，向本次启动配置的 `args` 末尾追加 `--workspace`、`test-reports/my-task`；使用客户端支持的临时覆盖，不提交任务专属配置。没有显式 workspace 时沿用 Chrome MCP 的 roots/默认访问限制，不设置 `--workspace=/`。

### 配置维护和防回归

- OpenCode 项目集成已停用；同步器不再生成 `.opencode/`，旧 `--opencode` 参数明确报错。
- `scripts/mcp.source.json` 管理生成区；Codex 的 `PROJECT-NATIVE MCP` 区直接维护，同步器保留其内容。
- `node scripts/sync-mcp.mjs` 在写任何目标前，用 Python 标准库解析原始与最终 TOML，并检查机器路径；`--check` 同样执行校验。发现冲突、非法 TOML、重复键或固定路径时失败，不部分写出其他目标。
- `python3 -B .agents/mcp/validate-config.py --project` 同时检查原生 PI 与 DSH 路径；DSH schema 由官方客户端验证。
- `python3 -B .agents/mcp/test_config.py` 覆盖真实 linked worktree、子目录、空格路径、缺依赖/凭据、坏配置拒绝、安装器失败和初始化幂等；安装器回归使用外部工具替身，不计为新机器真实安装证据。

## Vue Agent MCP

锁定 Vite `8.3.0`、`vite-plugin-vue-devtools 9.0.0-rc.2`、`@vitejs/devtools 0.7.6`，连接器使用批准的 `@vue/devtools-agent 9.0.0-rc.1 connect`；插件内部 Agent 为其自身依赖 `9.0.0-rc.2`。启动器严格检查本地构建链版本。

共享配置限定开发服务、绑定 `127.0.0.1`，保留既有 Vue 插件注册，加入 Vite DevTools host。Vite 8 的 CommonJS 兼容选项恢复 SecureLS 2 行为；显式预构建间接依赖的 Agent devframe，避免 `safe-stable-stringify` 被原样作为 ESM 加载。保留 DevTools 客户端认证。

当前宿主拒绝读取两个 `.env.development`，这些文件保持原样。验收使用进程级 `VITE_DEVTOOLS=true`，例如在已有 runtime 上：

```bash
python3 tools/dev-cli/dev.py runtime status --json
VITE_DEVTOOLS=true python3 tools/dev-cli/dev.py service restart \
  --service touch-console --wait --timeout-seconds 60 --json
```

backoffice-admin 使用同一命令替换 service 名。页面出现 Unauthorized 时，通过官方 DevTools 本地一次性授权流程连接；不关闭认证，不保存或发布授权代码。Agent 先调用 `devframe_connect_list-instances`，按实际 `rootDir` 和端口选择当前 worktree；再通过 `devframe_connect_call-tool` 调用该页实时发现的工具。页面工具 namespace、app/component ID 在刷新后重新发现。

2026-10-21 已通过真实 stdio MCP 读取两应用的 Vue 3.5.27 应用、组件树、组件状态、Pinia 树及状态样本：backoffice `/auth/recovery` 的 `core-user.userInfo=null`、Touch 租户选择页的 `touch-tenancy` 状态。两页 runtime-health 为 ready、Console 无 error/warn、观测资源无 HTTP 失败。只读调用未修改业务状态。原生启用与全前端检查最终结果以 #360 当前交接记录为准；SDK 证据与逐客户端验收分开记录。

## DBHub 身份与隔离

项目运行配置使用 `.config/files/dbhub.toml`，通过 `.config/integrations.json` 的 `DBHUB_CONFIG_FILE` 定位；相对路径以本工作树根为准，也支持获准的绝对原生文件路径。文件要求当前用户所有、权限 `0600`，密码继续由显式 `DBHUB_AUTH` 注入，不写入 integrations。仓库内 `dbhub.toml` 保留为不含密码的模板：覆盖两个本地实例的 **21 个服务主库**，postgres1:5431 的 11 个（含 `66Cafe_GlobalOperations`）、postgres2:25432 的 10 个。E2E 临时库（`e2e_*`、`inc264_*`、`inc285_*`）与 `postgres`、模板库不纳入；更换实例或新增库须核对授权与本机配置，不能仅凭模板认定当前数据库可用。

设计目标是简洁：
- 复用已有 `postgres` 身份，不新建角色、不授予权限、不改 HBA、不改所有权。
- 依赖 DBHub 原生能力：`lazy`、`query_timeout`、`pool_max_connections`、逐源注册工具。
- 不设自制 provisioning / 启动预检 / 安全校验层。

代价：该身份具备管理能力，边界由 TOML 中的库清单承担；需接受本机 loopback 环境的信任假设。`readonly=false` 时 DML 与 DDL 同时可用，DBHub 配置本身不区分两者。

启动命令（stdio）：

```bash
DBHUB_AUTH="$(printf %s "$PGPASSWORD" | jq -sRr @uri)" \
  bash .agents/mcp/start-server.sh dbhub
```

工具按源注册：21 源 × 2 种 = **42 个 MCP 工具**（`execute_sql_<id>`、`search_objects_<id>`）。实测 `tools/list` 返回 42 个。

## 已实测

- `SELECT`、`CREATE TABLE`、`INSERT`、`ALTER TABLE`、`DROP TABLE` 在 `public` 内全部成功。
- 既有业务表可加列并删列，回读确认恢复；两实例遗留探针对象为 0。
- 非清单库没有对应工具，调用 `execute_sql_p1_binding` 返回 `Tool not found`。

## 凭据

单个环境变量 `DBHUB_AUTH`，取 `postgres` 密码的 URL 编码值。客户端从环境注入，不写进仓库、不进 argv、不进日志。

## 环境前提

`fs.inotify.max_user_watches` 当前为 65536。本轮 21 源实际启动未触发 ENOSPC，但若增加源或并发客户端后出现 ENOSPC，由用户在本机执行：

```bash
sudo sysctl -w fs.inotify.max_user_watches=524288
```

该命令只修改运行内核，不持久化。Agent 不接收 sudo 密码。


## 维护与验收

- 启动路径在运行时定位当前 worktree；切换 checkout 或机器后执行上述初始化，不修改共享配置路径。
- 启动器要求 Node >=24 / npx、Python >=3.11；GUI PATH 缺少 Node 时复用已安装的 Node 24。首次 npx 可能下载固定版本。参数错误退出 64，缺少/不安全前置退出 78；stdout 仅 MCP 协议。
- 配置回归：`python3 -B .agents/mcp/test_config.py`；shell：`bash -n .agents/mcp/start-server.sh`；同步：`node scripts/sync-mcp.mjs --check`。
- 共享链选择 AFFECTED：正常/frozen pnpm install 与 `check` 通过；最终 `test:unit` 为 662 文件、5015 测试通过，Node 段 23/23 通过；Touch/Ops/HQ 构建通过且生产注入标记扫描无命中。backoffice 构建仍因既有 `@vben-core/crud-tenant` 解析失败，保留未通过结论。业务 Journey E2E：`NOT_AUTHORIZED / E2E_DEFERRED_BY_REPOSITORY_POLICY`。
- **逐客户端人工验收**：PI-Desktop 重载项目 MCP，Codex Desktop 重开可信项目会话，DSH 用上述 overlay 启动；各自调用实例发现，按 rootDir 选页，再只读调用 list-apps/component-tree/component-state/Pinia inspector。当前 SDK 与浏览器证据不代表三客户端全部通过。
- ABP Studio 沿用现有安装，打开当前 worktree solution 后以 `get_solution_info` 核对归属；Microsoft Learn/Context7 保持原生 HTTP 配置，Chrome 使用固定隔离无头 MCP。

配置来源：官方 Codex schema、PI-Desktop Rust MCP 配置结构、已安装官方 DSH MCP Config、DBHub 1.5.0 TOML loader；Vite 官方 migration/dep-optimization 文档及锁定版本包源码。版本、证据、一次独立审查与待人工验收记录均归 #360。

PostgreSQL 16 权限/owner 事实源：`https://www.postgresql.org/docs/16/ddl-priv.html`、`https://www.postgresql.org/docs/16/role-membership.html`、`https://www.postgresql.org/docs/16/sql-altertable.html`、`https://www.postgresql.org/docs/16/sql-droptable.html`。本轮只做文档一致性与无行为变更检查；历史协议/回归结果保留原义，不计作新权限策略验收。
