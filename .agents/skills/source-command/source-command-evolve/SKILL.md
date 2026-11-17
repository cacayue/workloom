---
name: "source-command-evolve"
description: "将相关 instincts 聚类进化为 commands / skills / agents（支持按域）"
---

# source-command-evolve

Use this skill when the user asks to run the migrated source command `evolve`.

## Command Template

# /evolve 命令

将零散的 instincts（本能规则）按相似性聚类，进化为更高层的可复用结构：
- **Command**：用户显式触发的一组可重复动作
- **Skill**：应自动触发的行为/规范
- **Agent**：复杂多步骤流程（调试、重构、研究等）

> 默认仅预览（不写文件），必须加 `--execute` 才会落盘。

---

## 用法

```text
/evolve
/evolve --domain backend|web|testing|docs|ops
/evolve --threshold 3
/evolve --type command|skill|agent
/evolve --execute
/evolve --dry-run
```

* `--domain <name>`：仅处理指定域的 instincts
* `--threshold <n>`：形成聚类所需的最小 instincts 数（默认 3）
* `--type <...>`：仅生成指定类型
* `--execute`：实际生成文件（默认仅预览）
* `--dry-run`：强制只预览（等价于不加 --execute，用于脚本明确表达）

---

## 路径约定

使用显式 `HOMUNCULUS_HOME`；未设置时使用项目内 `.gos/work/homunculus/`。

- 输入：`<home>/instincts/`。输入不存在时报告缺失并停止，不创建空输入。
- 输出草稿：`<home>/evolved/{commands,skills,agents}/`。默认只预览，`--execute` 才写入。
- 项目已退役的宿主目录不作为输入回退或输出目标；显式配置指向这些项目目录时停止并要求调整。
- 生成草稿保留来源回链；采纳为共享技能时走 `source-command-skill-govern`，统一维护 `.agents/skills/`、清单和目录。宿主专用命令与角色不自动安装。

---

## 进化规则

### → Command（用户显式触发）

满足以下特征之一：

* 多条 instincts 描述“当用户要做 X 时”的步骤序列
* 可复用且可重复执行的流程
* 能明确产出：创建/生成/变更某类工件

示例（后端 ABP）：

* new-entity-step1：新增实体与配置
* new-entity-step2：生成迁移并更新 schema
* new-entity-step3：补齐 DTO/应用服务/接口

→ 生成：`/new-entity` command

### → Skill（自动触发行为）

满足以下特征之一：

* 可由触发模式匹配（例如：当写到某类代码/出现某类错误）
* 属于代码风格/安全防护/错误处理的“自动护栏”

示例（前端 Vben）：

* avoid-v-html：避免不安全渲染
* sanitize-html：必要时做净化
* safe-redirect：跳转白名单策略

→ 生成：`xss-guards` skill

### → Agent（复杂多步流程）

满足以下特征之一：

* 需要隔离与深度推理（调试、性能分析、重构、方案调研）
* 多步迭代，且每步需要证据与验证

示例：

* debug-check-logs
* debug-isolate
* debug-min-repro
* debug-verify-fix

→ 生成：`debugger` agent

---

## 处理流程（建议实现）

1. 读取 instincts（支持按 `--domain` 过滤）
2. 按以下维度聚类：

   * domain 相同优先
   * trigger 模式相似（when/if/在...时）
   * 动作序列关系（step1/step2/step3）
3. 对每个聚类（≥ threshold）：

   * 判断类型：command / skill / agent
   * 生成文件内容（含来源回链）
4. 输出预览报告（默认）
5. `--execute` 时写入目标目录

---

## 输出预览格式

```
🧬 Evolve Analysis
==================

Found N clusters ready for evolution:

## Cluster: <主题>
Instincts: a, b, c...
Type: Command|Skill|Agent
Confidence: 0-100%

Would create:
  - <path>
```

---

## 生成文件格式（示例）

### Command

```markdown
---
name: new-entity
description: ABP 新增实体（含迁移/DTO/应用服务）
command: /new-entity
evolved_from:
  - new-entity-step1
  - new-entity-step2
  - new-entity-step3
domain: backend
---

# /new-entity

## Steps
1. ...
2. ...
3. ...
```

### Skill

```markdown
---
name: xss-guards
description: 前端 XSS 防护与安全渲染规范
evolved_from:
  - avoid-v-html
  - sanitize-html
  - safe-redirect
domain: web
---

# XSS Guards Skill
...
```

### Agent

```markdown
---
name: debugger
description: 系统化调试流程 Agent
model: sonnet
evolved_from:
  - debug-check-logs
  - debug-isolate
  - debug-min-repro
domain: testing
---

# Debugger Agent

```
