# M1.6 F1 统一工作输入与原生 Skill 发现实施计划

- **工作项**：[docs/work/m1.6-unified-composer-inputs.md](../../work/m1.6-unified-composer-inputs.md)
- **里程碑与 Feature**：[M1.6 F1: unified-composer-inputs](../../milestones/M1.6.md#f1-unified-composer-inputs--统一工作输入与原生-skill-发现)
- **基线**：`milestone/m1.6 @ 98f27cd8`
- **不变量与非目标**：不引入 `[[` 知识库双链（留 M2）、不引入 `@Agent` 委派（留 M1.7）、不在 `apps/desktop` 编写测试文件（严守 ADR 0012）、不向已超 400 行的 `apps/desktop/src/features/thread/tiptap-composer.tsx`（413 行）新增业务逻辑。

## 1. 现状与缺口锚点

| 层 | 现状锚点 | 缺口 |
| --- | --- | --- |
| Contracts | `packages/contracts/src/provider/server-provider.ts:13-31,120-130`；`providers-contract.ts:12-15` | 已有 `skillsSchema` / `slashCommandsSchema` / `workspaceSnapshots` 定义，缺按 `instanceId + cwd` 查询工作区快照端点与原生命令执行回执契约。 |
| Provider-Core | `packages/provider-core/src/` | 缺共享流式 Frontmatter 预算保护扫描器（支持 `recursive` 与 `single-layer + skills.json`）。 |
| Server / Codex | `apps/server/src/providers/codex/_internal/managed-snapshot.ts:92-93` | `slashCommands: []`、`skills: []` 硬编码为空，未接入工作区/用户级 Skill 扫描与原生命令能力。 |
| Desktop | `apps/desktop/src/features/thread/composer-trigger.ts:40-44`、`composer.tsx:293`、`tiptap-composer.tsx:62` | `/compact` 硬编码并直接 `submit(false, command.name)` 伪发送；`skills` 未接真实快照；缺切换目标草稿重验与采用态展示。 |

## 2. 开发前四项检查

1. **归属**：
   - `packages/provider-core/src/skills/`：共享流式 Frontmatter 预算扫描器（`recursive`、`single-layer + skills.json`）。
   - `packages/contracts/src/provider/`：工作区能力快照查询、原生命令回执及 `$技能` 采用态契约。
   - `apps/server/src/providers/` & `apps/server/src/transport/`：按 `instanceId + cwd` 解析 `workspaceSnapshot` 与原生命令路由。
   - `apps/desktop/src/features/thread/composer-target-validation.ts` & `composer-command-dispatch.ts`：独立模块承接目标切换草稿重验与命令分发，不向 `tiptap-composer.tsx`（413 行）塞入新职责。
2. **实现选择**：复用现有 `server-provider.ts` 结构与 `composer-trigger.ts` 触发器；流式 Frontmatter 扫描器自建于 `provider-core`（零新依赖、精确控制单文件/总字节/总条目上限）。
3. **多阶段状态**：
   - `$技能`：`available`（目标快照可选）→ `selected`（草稿选中）→ `adopted | unknown`（Run 回执确认或标未知，严禁由选中推断已采用）。
   - 草稿重验：`valid` ↔ `stale(reasons[])`（失效时保留完整草稿与原文、阻止静默发送、移除或重选后恢复）。
4. **旧入口退役**：同切片直接删除 `composer-trigger.ts:43` 硬编码的 `/compact` 与 `composer.tsx:293` 的 `submit(false, command.name)` 伪执行分支，统一改由目标 `workspaceSnapshot.slashCommands` 驱动。

## 3. 切片与执行顺序

### S1：共享 Skill 扫描底座、Codex 原生发现与工作区能力/命令契约
- **涉及包**：`packages/provider-core`、`packages/contracts`、`apps/server`
- **交付**：
  1. 流式 Frontmatter 预算扫描器（读至第二个 `---` 即停，总条目/单文件/总字节预算、符号链接/越界防护、`recursive` 与 `single-layer + skills.json` 双策略）；
  2. Codex 驱动按用户级 + 工作区级（`cwd`）发现原生 Skill 并上报真实 `slashCommands`；
  3. Host 暴露按 `instanceId + cwd` 获取工作区快照端点与原生命令执行入口（不支持命令显式拒绝）。
- **验证**：`pnpm run check && pnpm test`；若获 4B 写测授权，在 `packages/provider-core` 与 `apps/server` 增补预算截断、单层清单隔离与伪命令拒绝测试。

### S2：Desktop 统一工作输入接线、`/命令` 真实分发与切换目标草稿重验
- **涉及包**：`apps/desktop`（必要时辅以 `packages/contracts` 类型复用）
- **交付**：
  1. 接入真实 `workspaceSnapshot` 的 `$技能` 与 `/命令`，彻底移除 `/compact` 伪发送；
  2. 切换 `instanceId` / `model` / `checkout` 时重验 `@文件`、`/命令`、`$技能` 与线程引用，失效保留原文并内联提示重选/移除；
  3. 在 Run 回执/采用记录中如实区分 `$技能` 的 `adopted` 与 `unknown`。
- **验证**：复用现有 Composer 胶囊与告警原语（不新增面板/复杂弹窗）；Desktop 按 4A 实页取证（深浅双主题、`1440×900` 与 `400×900`、同轮 Host/SQLite 读回）。

## 4. BDD 补盲行为与验证锚点

1. **流式预算截断**：超长 `SKILL.md` 仅读 Frontmatter 即停；超条目/总字节预算时确定性截断并记录状态。
2. **驱动目录边界忠实性**：`single-layer + skills.json` 不递归扫出未声明子目录的幽灵 Skill。
3. **本地 vs 原生 `/命令`**：`/clear`、`/model` 纯本地生效且 Host 0 新增 Run；不支持的驱动命令不出现且后端拒绝伪执行；支持的原生命令返回真实回执。
4. **切换目标重验草稿**：含 `@文件` + `$技能` + 线程引用的草稿切换目标后，原文与芯片完整保留，失效项标明原因并阻止静默发送，清理/重选后恢复可发。
5. **`$技能` 采用诚实性**：驱动未回报采用时明确标为 `unknown`，不伪造已采用。
