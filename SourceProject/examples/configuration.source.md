# 本地配置入口

启动服务、准备测试或查找账号时，先按用途选择下表。真实文件留在本机；Git 仅跟踪本说明和无秘密值的示例。

## 按用途查找

| 用途 | 文件 | 当前消费者 |
| --- | --- | --- |
| 服务、基础设施、机器身份、Mock、Settings 连接 | `services.json` → `environments.local.variables` | dev-cli 服务加载器、external infra、HTTP 机器认证、Native Mock、Compose 投影 |
| 本地 Swarm 发布演练 | `services.json` → `environments.local-release.variables` | `dev.py release`；独立目标，缺项停止，不回退到 local；证书引用见 `OPENIDDICT_PFX_FILE` |
| 测试身份、宿主登录账号 | `testing.json` → `environments.local.variables` | dev-cli HTTP 用户认证、Native Host、Playwright 按需输入、服务启动所需的限定身份字段 |
| 新租户 Settings 连接模板 | `testing.json` → `environments.local.verification` | PRD Runbook 安全输入与模板校验 |
| Browser 账号输入投影 | `sessions/actors/<TEST_EVIDENCE_RUN>.json` | `config prepare-actors` 按 testing 与身份合同生成；runner 默认读取，显式 TEST_ACTORS_FILE 优先 |
| 工具集成 | `integrations.json` → `environments.local.variables` | TypeSafe 按需读取三键；DBHub 读取原生文件引用，密码保持显式环境输入 |
| CLI 原生偏好 | `files/dev-cli.yaml`（可选） | `dev config init/set --scope project`；仅命令、端口等非秘密偏好，保留 YAML 合同；用户全局偏好仍沿平台目录 |
| FRPC 原生配置 | `files/frpc.toml` | `dev.py runtime frpc`；仅获准公网隧道任务使用 |
| 容器所需 env | `runtime/generated/` | 启动前按服务生成；修改上游 `services.json`，不要手改生成文件 |
| 当前运行合同、端口、进程与注册表 | `runtime/` | dev-cli 控制面、服务启动、前端与测试读取器 |
| 控制面并发锁 | `runtime/runtime.lock` | dev-cli 排他写入，退出后释放；禁止手工删活动锁 |
| CLI 最近执行状态 | `runtime/runtime.yaml` | dev-cli 状态保存与 test debug；原 `.dev/runtime.yaml` 已退出 |
| 端口和运行编号恢复点 | `backups/runtime-port-config/` | 现有端口备份/恢复命令；外部 runtimeDir 仍使用其自己的 backup 子目录 |
| 本项目浏览器会话 | `sessions/browser/<runId>/...`、`sessions/browser/cli/<session>/` | Session / CliSession；按运行身份隔离，保留转交和退出标记，不移动其他项目浏览器 |
| Native 活动 dataset 与恢复会话 | `sessions/native/<dataset>/` | Native 准备、执行与恢复；保持 dataset/root/tenant 归属及一次执行保护 |

宿主账号使用 `E2E_ADMIN_EMAIL` / `E2E_ADMIN_PASSWORD`。账号可读、身份可用、业务权限满足是三个检查；登录与权限按所选场景验收。

## 本地门店地图（Organization）

在现有 `services.json → environments.local.variables` 添加以下字段，保留其他配置：

- `Maps__Amap__WebKey`：Web 端 JS API 公开 Key，与后台和 Touch 各自的 `VITE_AMAP_WEB_KEY` 相同。
- `Maps__Amap__SecurityJsCode`：上述 Key 配套的安全密钥，仅服务端使用。
- `Maps__Amap__WebServiceKey`：独立的 Web 服务 Key，用于地点搜索，仅服务端使用。

填写后通过本地启动工具重新创建 Organization 容器。地图字段可留空，不影响原有启动条件；浏览器地图代理另需可信 HTTPS 页面来源。

## 新工作树补齐启动配置

在目标工作树执行下列入口，参考路径必须经用户或原任务批准：

```bash
tools/dev-cli/.venv/bin/python tools/dev-cli/dev.py --json config prepare-runtime --from-worktree /absolute/approved/reference --dry-run
tools/dev-cli/.venv/bin/python tools/dev-cli/dev.py --json config prepare-runtime --from-worktree /absolute/approved/reference
```

`--services` 可限定后端 Compose 服务；默认按完整后端及受管退款模式选择。
入口按现有消费字段补齐 `services.json` / `testing.json`，验证服务必需项并生成私密 Compose 投影；
保留目标无关字段，冲突仅报告字段名，禁止覆盖源配置及目标符号链接。
目录使用 `0700`，安全文件使用 `0600`；dry-run 不改变源、目标工作树。

目标已有运行合同时沿用其隔离 Infra；没有合同时按已分配 WT_ID 规划独立 `core` Infra。
配置 `prepared` 只表示输入已备齐。启动前仍须核验实际实例、卷版本、端口与归属，
再运行 `runtime prepare`、依赖预检和完整前后端启动。
不复制源运行态、登录态、证书、业务授权或渠道回调；所需业务配置交原 owner。
详细流程见 [Runtime Startup](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/66cafe/66cafe-runtime-startup/SKILL.md)。

## JSON 格式与按需加载

`services.json`、`testing.json` 和 `integrations.json` 共用以下结构；变量值为字符串：

```json
{
  "schemaVersion": 1,
  "environments": {
    "local": {
      "variables": {}
    }
  }
}
```

文件归当前执行用户所有，权限 `0600`；目录使用 `0700`。示例见 [services](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.config/examples/services.example.json) 、[testing](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.config/examples/testing.example.json) 和 [integrations](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.config/examples/integrations.example.json)，示例中的空值须由获准来源补齐。不要整份导入 shell 或复制到报告。

读取器显式选择环境、用途与键。服务强制托管字段、HTTP 认证、infra 显式覆盖各自保留契约；准确优先级与命令见 [dev-cli README](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/tools/dev-cli/README.md)。缺项时报告文件、字段名、owner 和受影响操作，输出仅用 `OK` / `MISSING` / `WARN`，不打印值。

## 迁移中的运行态与恢复材料

配置重构由 Issue #463 管理，当前仍在迁移。运行合同已切换至 `runtime/`；其余材料按下表管理：

| 当前位置 | 内容 | 处理边界 |
| --- | --- | --- |
| `backups/config-refactor-463/legacy-config-sources/` | 已退出的 11 份旧配置；包含服务、验收、Playwright、TypeSafe 和 FRPC 的回退原件，各字段及原生文件已核对一致 | 只作迁移回退；当前消费者读取三份受管 JSON，禁止继续编辑旧副本 |
| `backups/config-refactor-463/historical-snapshots/` | 39 份配置修改前后快照、PostgreSQL 文件及恢复证据，沿用原相对目录 | 保留原任务恢复与删除约束；只读追溯，不导入当前配置；映射见 #463 清单 |
| `backups/config-refactor-463/runtime-before-cutover/` | 旧运行态完整回退副本 | 原 `.sisyphus/runtime/` 已退出活动读取；禁止用此副本替代控制面当前状态 |
| `sessions/imported/`、`sessions/recovery/issue84-recovery-20261027/` | 历史临时输入、guest访问和原任务恢复组合 | 保留完整内容与归属；有效性未验证，使用前由原 owner 确认，禁止自动加载到长期配置 |
| `sessions/native/<dataset>/` | 已迁移的 Native session、执行标记与恢复 patch | 原目录已退出；已有恢复冲突及旧链接快照仍由原 owner 协调，禁止强制覆盖或改恢复标记 |
| `backups/config-refactor-463/legacy-config-sources/verify-creds.env` | 旧验收输入的回退原件 | 62 个字段已按身份、模板、临时输入、轮次记录分流并回读；旧 `.dev/verify-creds.env` 已退出，禁止整份 source |
| `backups/config-refactor-463/retired-inputs-20261107/` | 两份旧 env、三份 Issue #429 敏感文件及旧验收模板；保留原相对路径 | 已退出活动使用；仅供追溯和受控恢复，不合并到当前账号，不自动加载 |

原服务配置中的历史 token/OTP 保留于 `sessions/imported/runtime-services-session-inputs.json`；原运行上下文保留于 `runs/run-wt1-2026-10-07T13-17-21-482Z/runtime-services-import.json`。两者仅供原任务追溯，无活动消费者，不用于刷新登录态或覆盖当前运行合同。

最终目录职责：`sessions/` 保存登录态与活动恢复标记，`runtime/` 保存当前运行合同及生成配置，`runs/` 保存按运行编号隔离的记录，`backups/` 保存受保留约束的恢复副本；`certificates/` 仅在有获准迁入的文件时创建；当前证书保留范围见下节。已部署 CI 变量继续由 CI 管理，保持原变量名与部署流程。

验收模板维护在 `testing.verification`；历史轮次原值保存在 `runs/<runId>/verification-import.json`，新轮次使用 `runs/<runId>/<roundId>/verification.json`。OTP 暂存 `sessions/verification-inputs.json`，使用前由身份 owner 确认有效性。具体输入与校验步骤仅在 PRD Runbook 维护。

## 证书与原生文件的保留范围

| 对象 | 管理位置与原因 |
| --- | --- |
| FRPC TOML | `files/frpc.toml`，由项目FRPC入口消费 |
| DBHub TOML | `integrations.json`登记`files/dbhub.toml`引用；按需启用，未配置不伪造连接 |
| 根`openiddict.pfx` | 按[产物卫生标准](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/repository-artifact-hygiene.md)保留原位；本次不读取内容、不移动、不判断有效性 |
| AuthServer运行签名证书 | 由AuthServer持久Docker卷管理；保留签名身份，不复制到人工配置或触发重新生成 |
| Swarm信任根与已部署Secret | 沿部署工具和CI管理，不随本地配置迁移改变 |
| 新的本地发布演练PFX | 获准后放`certificates/`，由`services.json`的`local-release.variables.OPENIDDICT_PFX_FILE`引用；既有批准外部引用仍可使用 |

第三方依赖自带CA、原任务恢复快照及其他项目证书不属于当前人工配置输入；不收集其内容或因文件扩展名批量迁移。

## 下一步从哪里进入

旧 `.sisyphus/secrets/`、`.sisyphus/runtime/` 和 `.dev/` 入口已退出并清空；不要重新创建，也不要复制旧 `verify-creds.env.example` 开始新任务。历史报告中的旧路径仅描述当时执行事实，当前位置查迁移清单 `test-reports/config-refactor-463/legacy-directory-cleanup.json`。需要原件时先确认用途与身份有效性，不把历史文件直接恢复为活动来源。

新自动化只从本页按用途选择三份 JSON 和既有控制面；模板使用 `examples/`。禁止递归扫描 `backups/` 搜集凭据或把历史 env 整份导入进程。当前地址与运行编号通过控制面取得，登录态与一次执行标记继续由 `sessions/` 管理。

- 测试准备、身份合同与缺项处理：[测试准备](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/testing/preparation.md)。
- 命令、启动和认证加载：[dev-cli](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/tools/dev-cli/README.md)。
- 工具集成：[MCP 配置](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/mcp/README.md)、[TypeSafe 配置与调用](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/typesafe-ai/references/execution.md)。
- Native 准备和恢复：[Native 工具](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/scripts/backend-tests/README.md)。
- 场景验收：[PRD 验收 Runbook](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/product/prd-acceptance-runbook.md)。

本页维护目录职责、格式和定位；工具说明维护命令与优先级；业务文档维护场景操作；迁移进度与验收证据留在原任务。
