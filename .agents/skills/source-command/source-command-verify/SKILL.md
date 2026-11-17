---
name: "source-command-verify"
description: "对当前代码状态进行工程级验证（支持 ABP/.NET + Vben/Vue monorepo）"
---

# source-command-verify

Use this skill when the user asks to run the migrated source command `verify`.

## Command Template

# Verification Command（验证命令）

对当前代码状态执行一套“可重复、可汇总”的验证流程，并输出简洁报告。
支持 monorepo：`src/backend`（ABP/.NET）与 `src/web`（Vben/Vue/TS）。

> 执行顺序固定；Build 失败必须立刻停止，其余检查建议尽量收集完整错误后再汇总。

---

## 用法

```text
/verify <quick|full|pre-commit|pre-pr> [--scope backend|web|all] [--base <ref>]
```

* `quick`：只做 Build + Types（或后端等价项）

* `full`：默认，执行全部检查

* `pre-commit`：适合提交前（更快，偏“门禁”）

* `pre-pr`：提 PR 前（full + 依赖漏洞扫描 + secrets 扫描）

* `--scope`：

  * `backend`：只跑后端
  * `web`：只跑前端
  * `all`：默认，两者都跑并分别汇总

* `--base`：对比基准（默认 `HEAD`；用于 Git diff 汇总）

---

## 执行顺序（必须严格按此顺序）

### 0. 解析 scope 与项目路径

* backend root：`src/backend`
* web root：`src/web`
* 若某目录不存在，跳过该 scope，并在报告中标注“未检测（目录不存在）”。

### 1. Build Check（构建检查）——失败即停止

* backend（ABP/.NET）：

  * `dotnet build <solution-or-project> -c Release`
* web（Vben/Vue）：

  * `pnpm -C src/web build`（或你们的 turbo pipeline）

> 任一 scope 的 build FAIL：立刻停止后续步骤，输出错误摘要 + 报告 FAIL。

### 2. Type/Static Check（类型/静态检查）

* backend：等价为“编译期静态检查”，可用：

  * `dotnet build` 已覆盖（若你们有额外 analyzer/nullable 策略，也可在此明确）
* web：

  * `pnpm -C src/web typecheck`（例如 `vue-tsc --noEmit` / `tsc -p tsconfig.json`）
* 报告必须尽量带 `file:line`（能从工具输出直接拿就拿）。

### 3. Lint/Format Check（规范检查）

* backend（可选但推荐）：

  * `dotnet format --verify-no-changes`（若团队采用 dotnet-format）
* web：

  * `pnpm -C src/web lint`（eslint 等）
* Lint/Format 出错：本步骤不强制 stop，但会在最终判定中计入 FAIL（见“判定规则”）。

### 4. Test Suite（测试）

* backend：

  * `dotnet test <solution-or-project> -c Release`
* web：

  * `pnpm -C src/web test`（若支持 coverage 建议加 `--coverage`）
* 报告：

  * 通过/失败数量（若工具支持）
  * 覆盖率百分比（若项目已配置；若未配置，标注“未采集（未配置）”，不要编造）

### 5. Secrets Scan（敏感信息扫描）

> `pre-pr` 必做；`full` 可选做；`quick/pre-commit` 默认跳过。

优先使用团队已安装的 secrets 工具（如 gitleaks/trufflehog 等）。
若环境无工具，则至少执行基础 grep（作为兜底，不等价于专业扫描）：

* 扫描范围：本次变更文件（优先）或仓库全量（可选）
* 重点模式：`API_KEY`、`SECRET`、`TOKEN`、`PRIVATE KEY`、连接串、云厂商 key 等
* 发现疑似凭据：计为 **CRITICAL**（默认 FAIL）

### 6. Debug/Console Audit（调试输出审计）

* web：扫描 `console.log` / `console.debug` / `debugger`
* backend：扫描 `Console.WriteLine` / `Debug.WriteLine`
* 输出：文件路径 + 行号（能拿到就必须给）
* 默认计为 HIGH（通常不阻断构建，但会阻断 pre-commit / pre-pr，按你们门禁要求可调）

### 7. Git 状态与变更摘要

* `git status --porcelain`
* `git diff --name-status <base>..HEAD`（base 默认 HEAD）
* 输出：

  * 未提交变更文件列表
  * 相对 base 的新增/修改/删除统计

---

## 判定规则（PASS/FAIL）

* Build FAIL：立即 FAIL
* Types FAIL：FAIL
* Tests FAIL：FAIL
* Secrets 发现：FAIL
* Lint/Format：默认 FAIL（可按团队策略降级为 warning，但需明确）
* Debug/Console：`pre-commit`/`pre-pr` 默认 FAIL，`full` 可允许 warning（需明确策略）

---

## 输出格式（简报）

```markdown
VERIFICATION: [PASS/FAIL]
Mode: [quick/full/pre-commit/pre-pr]   Scope: [backend/web/all]

Backend:
  Build:   [OK/FAIL]
  Types:   [OK/X errors]
  Lint:    [OK/X issues]
  Tests:   [X/Y passed, Z% coverage or N/A]
  Secrets: [OK/X found]
  Logs:    [OK/X debug prints]

Web:
  Build:   [OK/FAIL]
  Types:   [OK/X errors]
  Lint:    [OK/X issues]
  Tests:   [X/Y passed, Z% coverage or N/A]
  Secrets: [OK/X found]
  Logs:    [OK/X console/debugger]

Git:
  Dirty: [YES/NO]
  Changed since base: [N files]

Ready for PR: [YES/NO]
```

若 FAIL：列出 **CRITICAL/HIGH** 问题清单（含文件:行号）与修复建议。
