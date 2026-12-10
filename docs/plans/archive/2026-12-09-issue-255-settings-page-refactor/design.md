# #255 设置页面重构 · 架构与协议设计

本设计文档与 [PLAN.md](PLAN.md) 配套，定义 Issue [#255](https://github.com/cacayue/workloom/issues/255) 的单一配置真源 Schema、ORPC 契约、后端容错原子写盘、三层模型能力覆盖规则及前端接线边界。

## 1. 存储分层（Web → 本地桌面端零迁移）

| 存储层 | 物理介质 | 唯一归属 | 迁往本地桌面端后 |
| --- | --- | --- | --- |
| **显式配置真源** | `~/.workloom/settings.json`（`WORKLOOM_SETTINGS_PATH` 可覆写） | 全部用户显式声明的设置（`schemaVersion: 1`、`workbench`、顶层 Host/Worktree/Provider/项目覆写） | 零迁移，桌面端继续走同一 Host API |
| **首屏防闪烁镜像 + 瞬时 UI 态** | 浏览器 `localStorage` | 仅镜像 `theme` / `locale` 防止首屏闪烁（Host 返回后覆盖对齐）；保留草稿箱、滚动锚点、已读位点 `visited`、项目折叠态等高频 UI 态 | 丢失无害，不污染 `settings.json` |
| **业务实体账本** | `~/.workloom/state/host-state.db` | 项目注册表、线程/消息/Run 因果时间线、Worktree 槽位 | 原样沿用，不存用户偏好 |

## 2. `settings.json` 结构扩展（向后兼容现有 `ServerSettings`）

在现有 [packages/contracts/src/settings/server-settings.ts](../../../../packages/contracts/src/settings/server-settings.ts) 基础上向后兼容扩展：

```ts
export interface WorkbenchSettings {
  readonly localePreference: "system" | "zh-Hans" | "en";
  readonly theme: "dark" | "light";
  readonly followUpBehavior: "steer" | "queue";
  readonly collapseLongReplies: boolean;
  readonly sidebarProjectSort: "pinned_recent" | "recent" | "name";
  readonly sidebarRunningGroup: boolean;
}

export interface ProviderModelPreferences {
  readonly defaultModelSelection: ModelSelection | null;
  readonly favoriteModels: readonly string[];
  readonly hiddenModels: readonly string[];
}

export interface ProjectExecutionOverrides {
  readonly defaultModelSelection?: ModelSelection | null;
  readonly defaultThreadEnvMode?: ThreadEnvMode | null;
  readonly defaultRuntimeMode?: RuntimeMode | null;
}

export interface ServerSettings {
  readonly schemaVersion: 1;
  readonly workbench: WorkbenchSettings;
  // 既有字段完整保留：
  readonly continueThreadsAfterRestart: boolean;
  readonly worktreesDirectory: string;
  readonly defaultModelSelection: ModelSelection | null;
  readonly defaultRuntimeMode: RuntimeMode;
  readonly defaultThreadEnvMode: ThreadEnvMode | null;
  readonly newWorktreesStartFromOrigin: boolean;
  readonly defaultProjectScripts: readonly ProjectScript[];
  readonly providerInstances: Readonly<Record<ProviderInstanceId, ProviderInstanceConfig>>;
  readonly providerModelPreferences: Readonly<Record<ProviderInstanceId, ProviderModelPreferences>>;
  readonly projectOverrides: Readonly<Record<ProjectId, ProjectExecutionOverrides>>;
  readonly textGenerators: Readonly<Record<ProviderInstanceId, TextGeneratorConfig>>;
  readonly secretProviders: Readonly<Record<SecretProviderId, SecretProviderConfig>>;
}
```

### 三层模型能力解析优先级
新建对话或无显式选择时，模型与推理强度（`ModelSelection { instanceId, model, options }`）按固定优先级解析：
1. **单项目覆写**：`projectOverrides[projectId].defaultModelSelection`（非 `null` 时生效）
2. **全局默认策略**：`defaultModelSelection`（非 `null` 时生效）
3. **提供方默认回退**：选中某提供方但未挑具体模型时，读取 `providerModelPreferences[instanceId].defaultModelSelection`
4. **自动选择**：均为空时按就绪提供方首项默认模型回退，并经 `normalizeModelSelection` 按 `optionDescriptors` 裁剪合法强度/能力选项。

## 3. ORPC 契约（`packages/contracts/src/settings/settings-contract.ts`）

在 `packages/contracts/src/index.ts` 导出 `settingsContract`，并在 `apps/server/src/transport/http/routers.ts` 挂接：

- **`GET /api/settings` (`settings.get`)** → 返回：
  - `settings: ServerSettings`（敏感环境变量自动脱敏为 `valueRedacted: true`）
  - `meta`: `{ settingsPath, schemaVersion, envLocks: Record<string, string> }`（标识被 `WORKLOOM_HOME` / `WORKLOOM_SETTINGS_PATH` / `WORKLOOM_STATE_DIR` 接管的只读字段）
  - `diagnostics: readonly SettingsDiagnostic[]`（损坏语法或非法字段告警列表）
  - `storage: readonly StorageLocationSummary[]`（本机 5 处路径 `settings.json`、`host-state.db`、`attachments/`、`scratch/`、`worktrees/` 的真实路径与只读字节体积）
- **`PATCH /api/settings` (`settings.update`)** → 接收局部 Patch（Zod 校验）：
  - 后端串行写队列执行，合并当前内存快照与补丁（遇到 `valueRedacted: true` 的敏感环境变量自动保留磁盘原值）；
  - 写临时文件 + `rename` 原子替换；
  - 若文件当前处于语法损坏态，普通 `update` 拒绝静默覆写并返回明确错误，仅允许通过 `settings.overwriteDefaults`（对应 UI 二次确认「覆盖重置」）或用户手动修复后调用 `settings.reload`。
- **`POST /api/settings/reset-workbench` (`settings.resetWorkbench`)** → 仅将 `workbench` 块重置为默认值，不动 Provider、Worktree 与项目覆写。
- **`POST /api/settings/reload` (`settings.reload`)** → 从磁盘重新读取 `settings.json` 并刷新诊断结果。
- **`POST /api/settings/overwrite-defaults` (`settings.overwriteDefaults`)** → 损坏态二次确认后，以合法默认配置覆盖写盘（覆盖前自动备份 `settings.json.corrupt-<timestamp>.bak`）。

## 4. 容错降级与生效边界

1. **容错降级不崩、不覆写**：
   - 缺失 `settings.json`（`ENOENT`）：按默认值运行，零报错；首次用户保存时自动创建父目录与文件。
   - JSON 语法损坏：回退全量内存默认，记录 `diagnostic`（含文件路径与解析错误），绝不自动覆写磁盘原文件。
   - 局部字段类型/枚举非法：仅非法字段回退默认值，其余合法字段正常生效，同时附带字段级 `diagnostic`。
2. **生效时机清晰无幻觉**：
   - `workbench.*`（语言、主题、Steer/Queue、侧栏排序/运行中分组、长回复折叠）：写盘后前端更新 Query 缓存并同步 `ui-store` / `draft-store` / `localStorage` 镜像，**即时热生效**。
   - `defaultModelSelection`、`defaultRuntimeMode`、`defaultThreadEnvMode`、`worktreesDirectory`、`newWorktreesStartFromOrigin`、`projectOverrides`：更新 `SettingsService` 内存快照，**对下一次新建对话/Worktree 生效**，不中断运行中 Run。
   - `providerInstances` 变更：写盘后触发已有 `providers.refresh` 重新探测健康状态；涉及 CLI 路径/启动参数变更时 UI 明确提示“对下次新建会话或重启 Host 生效”。

## 5. 开发前四项检查

1. **模块归属与行预算**：
   - `apps/server/src/settings/settings-service.ts` 承接内存快照、串行写队列、原子写盘、容错解析与 5 处目录体积统计；`apps/server/src/transport/http/routers.ts` 仅做薄路由委托。
   - `apps/desktop/src/features/settings/` 新建 `api.ts` 与 `settings-container.tsx`，直接复用 Slice 1 已签字的 `SettingsModal` 及 5 分区纯展示组件，不把业务逻辑塞入 `workbench-shell.tsx` 或 `Threads.tsx`。
2. **状态与交互边界**：
   - 路径与参数文本输入严格在 `onBlur` / `Enter` 提交并校验，不逐字写盘；
   - 侧栏右键「项目设置」改为调用 `openSettings({ section: "workspace", projectId })`，直达设置页「工作区」并选中该项目。
3. **旧入口退役**：
   - Slice 2 接线完成后移除旧单列 `apps/desktop/src/components/workbench/settings-dialog.tsx` 与孤立弹窗入口（保留或按需收口 `project-settings-dialog.tsx` 避免 Knip 报无消费者死代码）。
4. **DB 与测试边界**：
   - 本次**不修改 SQLite 表结构**（零 DB 迁移）；
   - Desktop 按 ADR 0012 固定走 4A（静态检查 + 同构 Story + 离屏观测 + 实页验收）；后端跑既有 `pnpm run check && pnpm test`，未经授权不新增或修改测试文件。
