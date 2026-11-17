# Skill Lifecycle Standard

> Source of Truth: 本文定义仓库内 repo-local skill 的唯一治理流程。

## 适用范围

以下路径中的新增、更新、重命名、索引同步，全部适用本规范：

- `.agents/skills/**`
- `.agents/skills/CATALOG.md`
- `.agents/policies/local-skill-allowlist.txt`
- `.agents/policies/local-skill-allowlist.json`

## 非谈判规则

1. 所有 repo-local skill 的创建与更新，必须通过 `skill-creator` 工作流执行。
2. 禁止把“直接手改 `SKILL.md`”当作主流程；必要的手工微调也必须落在 `skill-creator` 会话内完成。
3. skill 目录发生变化后，必须同步刷新 allowlist 与 skills index，禁止把索引文件当作人工维护清单。
4. 提交前必须执行 skill 校验链；若校验失败，不得以“只是文档变更”为由跳过。

## 标准入口

### 人类/Agent 统一入口

- 命令入口：`.agents/skills/source-command/source-command-skill-govern/SKILL.md`
- Creator 来源：Codex 优先使用当前宿主暴露的 system `skill-creator`，从 Available skills 解析实际 `SKILL.md` 路径并记录来源。
- `.agents/skills/skill-creator/SKILL.md` 保留为对应宿主/历史工作流能力；同名技能分别识别，按当前宿主选择。
- 仓库 lifecycle 继续负责 allowlist、index 与校验链。更新已有 Skill 时保留 `agents/openai.yaml` 的 policy/dependencies；只在本次任务明确要求时调整这些字段。

### 标准执行链

1. 通过 `/skill-govern` 进入 skill 变更流程。
2. 在流程内加载并使用 `skill-creator` 完成 skill 草拟、更新或重构。
3. 运行本地技能清单刷新：

```powershell
pwsh .agents/skills/local-skills-manifest/generate-manifest.ps1
```

4. 刷新 `.agents/skills/CATALOG.md`。
   说明：刷新动作应通过 `skills-index-updater` 工作流完成，而不是人工逐条维护。
5. 执行校验：

```bash
node scripts/skills/validate-skills.cjs
```

校验器枚举 `.agents/skills` 根目录的全部实际源文件，核对 allowlist 名称集合及索引表中的源路径和名称，独立于 Git dirty 状态。路径列使用仓库根相对路径；历史别名可与 canonical 行合并，但链接标签须以源文件的 `name: ` 开头（例如 `[legacy-name: source](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/.agents/skills/legacy/SKILL.md)`）。缺失路径、失效源链接或名称不匹配均失败。索引覆盖仅证明可定位，宿主加载与行为需另行验证。

修改该校验器时运行 `node --test scripts/skills/validate-skills.test.cjs`，保护未修改 Skill、别名、失效链接及 allowlist 的独立失败信号。

6. 如果同时改动了 handbook 文档，追加执行：

```bash
pnpm -C src/web verify:doc-map
```

## 最小交付证据

每次 skill 变更至少应包含以下证据：

1. 变更的 skill 路径
2. 刷新后的 allowlist
3. 刷新后的 `SKILLS_INDEX.md`
4. `node scripts/skills/validate-skills.cjs` 的通过结果

## 失败处理

- `validate-skills.cjs` 失败：先修 skill frontmatter、allowlist 或索引同步，再重新执行。
- `verify:doc-map` 失败：先修 handbook 路由，再继续提交。
- 无法定位 skill 所属路径或名称：按 fail-closed 原则停止，标记 `Unknown/TODO`，不得编造 skill 元数据。

## 禁止模式

- 只改 `SKILL.md`，不刷新 allowlist
- 只改 `SKILL.md`，不刷新 `SKILLS_INDEX.md`
- 只补索引，不补真实 skill 文件
- 跳过 `skill-creator`，直接以 ad-hoc 方式维护 skill 生命周期

## 指令发现

Codex 沿仓库根到当前 cwd 选择指令文件；每个目录只取一个非空文件，顺序为 `AGENTS.override.md`、`AGENTS.md`、配置的 fallback。override 替换同目录普通文件，需显式保留适用的同目录约束；父目录规则仍沿链生效。其他宿主按实际发现机制核对。

单文件大小检查与 effective instruction chain（有效指令链）分开验证。Codex 默认 `project_doc_max_bytes` 是累计 32 KiB；根文件通过大小检查仅证明单文件条件。深层 cwd 累计所选文件，记录超限风险，宿主实际加载仍需单独证据。仓库不设独立根入口预算，只约束根到 cwd 的累计链。

来源：[Codex AGENTS 发现说明](https://learn.chatgpt.com/docs/agent-configuration/agents-md)。

### 仓库指令链静态检查

从仓库根运行 `pnpm -C src/web verify:agents-strict-entry`。检查 Git 跟踪与未忽略的新 AGENTS/override；node_modules 和 .worktrees 副本不纳入项目清单。逐目录计算根到 cwd 的默认链，计入 UTF-8 字节、空行分隔和托管块；同目录优先非空 override。
仓库 CLI 累计链超过 24576 bytes 失败；auditInstructions 默认 32768 bytes，在 28672 bytes 预警。不设单独根预算，静态输出不证明宿主完整加载。

- 输出大小写候选、排除原因与 gstack 源/模板链的实际字节；vendor 超预算单列告警，项目 PASS 只覆盖受管链。大小写变体仍须显式读取，不自动扩大继承范围。
- Markdown 链接相对所在文档；行内项目路径相对仓库根，显式 ./ 和 ../ 相对文档。禁止在两种作用域间择一碰巧成功；本地绝对路径、Windows 驱动器及 file URI 判为不可移植并失败。
- 参数路径与 glob 只分类报告，实际调用时绑定输入；命令、外链和锚点内容不作文件存在断言。安装包托管块的内部路径由对应版本安装包解析，字节仍入链；历史/可选链接的 title 保留理由，不能豁免同路径的必需引用。
- CLAUDE.md 和 docs2/testing/Agents.md 是显式引用校验源，不加入默认启动链。宿主全局指令、自定义 fallback/预算、Git 忽略的私有文件和实际模型加载另验；根启动会话编辑深层目录前仍读沿途指令。
- Strict 历史合同集中到 `docs2/references/openspec-history.md#strict-历史入口`。检查器同时验证根路由、现行 rd-harness、历史任务及三个实现脚本，缺失继续失败；不再要求根与 src 复制历史正文。

根文件保持全局权限、安全和必读触发；子域文件维护局部差异，跨目录共有要求集中到共同父级，操作细节归入已有真相源/Skill。移动条款时记录原位置、目标与触发入口，保留 Required checks 和 Human gates。talk-normal 生成块以 `.agents/skills/talk-normal/prompt.md` 为本地源，修改后通过同目录 `install.sh` 再生成并验证标记唯一、内容一致和块外规则保留；上游更新须审查本地修订，上游效果数据仅对应原提示词。

修改检查器时执行 `node --test scripts/skills/verify-agents-strict-entry.test.mjs`，覆盖累计字节/分隔、override、局部链接、失效引用与发现范围。
