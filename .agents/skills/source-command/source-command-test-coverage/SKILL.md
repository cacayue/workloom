---
name: "source-command-test-coverage"
description: "分析覆盖率并补齐缺失测试（支持 ABP/.NET + Vben/Vue monorepo）"
---

# source-command-test-coverage

Use this skill when the user asks to run the migrated source command `test-coverage`.

## Command Template

# Test Coverage（覆盖率分析与补测）

目标：分析测试覆盖率，识别低覆盖文件，补齐必要测试，并展示前后覆盖率变化。
支持 monorepo：`src/backend`（ABP/.NET）与 `src/web`（Vben/Vue/TS）。

## 用法

```text
/test-coverage [--scope backend|web|all] [--threshold 80] [--file-threshold 80] [--focus unit|integration|e2e|all]
```

* `--scope`：默认 `all`
* `--threshold`：域级整体覆盖率阈值（默认 80）
* `--file-threshold`：单文件覆盖率阈值（默认 80）
* `--focus`：优先补测类型（默认 all）

> 建议策略：backend 与 web **分别达到阈值**，再计算 overall，避免“平均数掩盖风险”。

## 流程

### 1) 生成覆盖率报告（按 scope 分域）

#### web（Vben/Vue）

1. 运行测试并生成覆盖率：

   * `pnpm -C src/web test --coverage`（或你们的等价命令）
2. 覆盖率输入文件（优先）：

   * `src/web/coverage/coverage-summary.json`

#### backend（ABP/.NET）

1. 运行测试并生成覆盖率（示例思路，按你们工具链落地）：

   * `dotnet test <solution-or-project> -c Release` + 覆盖率收集（Coverlet 或 XPlat）
2. 将覆盖率汇总为可读报告（推荐 ReportGenerator）：

   * 输出 HTML（给人看）
   * 输出 summary（给机器算阈值）
3. 覆盖率输入文件（推荐固定到项目目录）：

   * `src/backend/coverage/coverage-summary.json`（建议统一生成一个 JSON，便于后续处理）

> 如果暂时无法生成 backend 的 JSON summary，可先用 cobertura/opencover XML 解析生成摘要，但必须保证可复现。

### 2) 解析覆盖率并找出低覆盖文件

对每个 scope：

* 读取 coverage summary
* 找出低于 `--file-threshold` 的文件列表
* 输出每个文件的：

  * statements / branches / functions / lines（若有）
  * 当前百分比与缺口

### 3) 为每个低覆盖文件补齐测试

对每个 under-covered file：

1. 先做代码路径分析：

   * 未覆盖的分支（if/else、switch、异常路径）
   * 边界条件（null/undefined/empty/0/负数/极值）
   * 错误处理（throw、返回错误码、fallback）
2. 按优先级补测：

   * **Unit tests**：纯函数、utils、domain logic（优先）
   * **Integration tests**：API/服务编排/数据库交互（必要时）
   * **E2E tests**：关键用户路径/关键流程（少而精）

#### backend（ABP/.NET）测试建议

* Unit：Domain/Application 层业务规则、校验、映射逻辑
* Integration：HttpApi + TestServer（鉴权、输入校验、异常映射）
* 数据相关：使用测试数据库/容器（或 ABP 测试基类），确保隔离

#### web（Vben/Vue）测试建议

* Unit：utils、composables、store、权限判断逻辑
* Component：关键组件交互（Vue Test Utils）
* E2E：核心流程（登录/权限路由/关键表单提交）

### 4) 验证新测试通过

* 重新运行对应 scope 的测试（必须全绿）

### 5) 展示覆盖率前后对比

输出：

* scope 级整体覆盖率：before → after
* 低覆盖文件：逐文件 before → after
* 新增测试清单（文件路径）

### 6) 达标判定

* backend：整体 ≥ `--threshold`
* web：整体 ≥ `--threshold`
* overall（可选）：整体 ≥ `--threshold`
* 任一 scope 未达标：判定为未完成，并列出剩余低覆盖文件与建议补测路径

## 补测重点（必须覆盖）

* Happy path（正常流程）
* Error handling（异常/失败路径）
* Edge cases（null/undefined/empty）
* Boundary conditions（临界值、范围边界、分页边界等）
