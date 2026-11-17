# 项目配套工具

## 安装与入口

在仓库根目录执行；需要 Python 3.11+、Node.js 20+ 和 Git。固定工具依赖沿本目录 requirements；生成前检查使用仓库 Node 入口。

```bash
python3 -m venv .agents/skills/ub-mode/.venv
.agents/skills/ub-mode/.venv/bin/python -m pip install -r .agents/skills/ub-mode/requirements.txt
.agents/skills/ub-mode/.venv/bin/python -m pip check
```

可执行文件为 `.agents/skills/ub-mode/.venv/bin/{crapper,dryer,mutator}`。
无需全局安装或修改 shell 配置；`.venv` 已被仓库忽略，换工作树需重新安装。
三个工具同装在一个环境，Mutator 直接导入已安装的 Crapper。
上游均为 0BSD；Git 提交及依赖版本固定在 `requirements.txt`。

来源：[Crapper](https://github.com/unclebob/crapper)、[Dryer](https://github.com/unclebob/dryer)、[Mutator](https://github.com/unclebob/mutator)。
解析器首次使用可能下载语言组件；缺少组件或下载失败时保留失败并停止相关分析。

## 范围与安全

### 先按内容与用途选择检查

| 对象 | 代码质量工具适用性 | 验证方式 |
| --- | --- | --- |
| 本次受影响的可执行源码，包括截图、脱敏、文档处理脚本 | 适用；再确认语言、语法与覆盖率支持 | 原行为回归与适用工具检查 |
| 截图图片、视频、纯 Markdown/说明文档、生成报告 | N/A；不送入 Crapper/Dryer/Mutator | 按任务检查内容、视觉、链接、隐私或证据完整性 |
| 文档内实际作为程序执行的代码、可执行配置 | 只对受影响的可执行部分判断 | 按真实消费者与语言支持选择检查 |

先记录源码路径、变更行为、工具支持范围及测试来源。纯文档或证据产物变更不触发代码工具；工具安装、语言适配与全仓扫描不随之自动成为任务。

状态分开记录：非代码对象为 N/A；适用源码因语法或工具缺失无法分析为 BLOCKED；实际检查结果按原指标裁决。源码中的 0 函数/0 位点需要核对原因，不能直接当作通过，也不能把未识别源码改称截图资产来排除。

BLOCKED 必须带具体文件、工具、缺失能力、影响与恢复条件。它不自动改变截图有效性、业务测试结果或整个任务的启用状态；整体门禁由任务合同和用户明确决定裁决。保留已明确的启用条件，变更条件需记录新的决定。

例如 #378 原发现应写“`src/testing/browser-session/screenshot-mask.js` 的对象方法无法被固定版原生 Crapper/Mutator 发现”，并分别列出脱敏回归和截图证据结果。该语法现有项目入口见下节；原生 CLI 的限制仍保留。避免使用“截图不支持”“截图门禁失败”这类省略检查对象的表述。

### 上游依据与本地策略

2026-10-26 核对 GitHub 固定版本：[ub-mode SKILL](https://github.com/unclebob/ub-mode/blob/57a8bdd28e45ed41900ace0bafa2ff76dd9ed70f/SKILL.md) 规定函数 CRAP 与代码变异；[Crapper README](https://github.com/unclebob/crapper/blob/6fd92c4c9bcc56efb64a2f8743d5a2993bcfd42d/README.md) 定义源码函数复杂度/覆盖率；[Mutator README](https://github.com/unclebob/mutator/blob/a5a0cb803b66e0cdb8bf471b3b08af701d424a41/README.md) 定义源码变异，并复用 Crapper 函数发现。三者均未定义图片或文档质量门禁。上述 N/A/BLOCKED 分类及整体门禁边界为本仓适配规则。

### 执行边界

- JavaScript/TypeScript 对象方法使用项目入口 `tools/ub-mode-javascript/check.py {crapper|mutator} --root <隔离根> ...`，支持范围、原源码覆盖率采集与命令见该目录 README。入口仅在当前进程扩展固定引擎的函数发现，原源码、安装包与上游 CLI 保持不变；原生 CLI 的空结果不能替代此入口的真实分析。

- 本项目 Python、独立 TypeScript 文件可使用三个原工具。C# 的 CRAP/重复度使用项目适配入口 `tools/ub-mode-csharp/check.py`，支持范围与调用见该目录 README；变异使用下文 Stryker。`.vue` 单文件组件及适配层明确不支持的语法记 BLOCKED。
- 先选受影响文件及测试。RD任务的新隔离根使用 `.gos/runs/rd/<initiative>/<run-id>/quality/`，普通独立检查沿 `test-reports/<area>/<run-id>/`。复制前运行下方生成前检查；保留必要的相对路径、配置和依赖。正式结论写原任务治理目录并引用原始结果，工件归属沿 `docs2/handbook/standards/repository-artifact-hygiene.md`。
- 所有工具显式传入 `--root`。它们会写入该根下的 `.metrics/`；Mutator 还会创建 `target/mutation-workers/`。禁止在业务仓库根直接运行默认全树命令。
- Mutator 的基线测试会先在指定根运行；测试的数据库、网络和文件副作用仍按任务授权检查。使用隔离副本，保留原工作树；限制 `--max-workers`，避免默认占满 CPU。
- 优先用项目原测试命令生成当前副本覆盖率，成功后使用 `--use-existing-coverage`。默认覆盖率生成可能安装依赖或替换已有报告，须先确认副作用。Python 报告可写 `coverage/lcov.info`。

固定版工具按绝对路径中的 `test`、`tests` 等段跳过测试；工作树自身名为 `test` 时也会误跳源码。遇到该情况，保留原失败，在任务获准的Git外隔离目录按原相对路径复制受测源码与测试，再检查该根、生成新鲜覆盖率并运行；不改源码身份或安装包。变异worker中的测试还须实际读取worker副本，Node相对URL启动脚本时使用 `--preserve-symlinks --preserve-symlinks-main`，并核对真实位点和执行结果。

## 已验证调用方式

下例复用 #376 的隔离 Python 样本；其他任务替换样本根、源文件和匹配测试。

```bash
TOOLS="$PWD/.agents/skills/ub-mode/.venv/bin"
RUN="$PWD/test-reports/tooling/ub-mode-20261026/python-sample"
node scripts/verify-artifact-hygiene.mjs --raw-dir "$RUN" || exit $?
cd "$RUN"
PYTHONPATH=. "$TOOLS/python" -m coverage run --source=core/shared -m pytest -q -c /dev/null -p no:cacheprovider tests
"$TOOLS/python" -m coverage lcov -o coverage/lcov.info
"$TOOLS/crapper" --root "$RUN" --use-existing-coverage core/shared/json_io.py
"$TOOLS/dryer" --root "$RUN" --threshold 0.8 core/shared/json_io.py
"$TOOLS/mutator" --root "$RUN" --use-existing-coverage --max-workers 2 \
  --test-command "PYTHONPATH=. $TOOLS/python -m pytest -q -c /dev/null -p no:cacheprovider tests" \
  core/shared/json_io.py
```

逐条检查退出码；覆盖率命令失败后停止，禁止读取旧报告作为当前证据。

RD调用在复制源码前绑定本轮根，并在失败时停止：

```bash
REPO="$PWD"
: "${INITIATIVE:?bind the owning initiative}" "${RUN_ID:?bind this run}"
RUN="$REPO/.gos/runs/rd/$INITIATIVE/$RUN_ID/quality"
node scripts/verify-artifact-hygiene.mjs --raw-dir "$RUN" \
  --formal-dir ".gos/rd/initiatives/$INITIATIVE/reviews" || exit $?
```

`INITIATIVE` 与 `RUN_ID` 取原任务执行绑定；该检查不创建目录。原始根必须被所属Git仓库忽略，正式结果必须保持Git可见。历史续跑可使用已分类且已忽略的旧根；Git外部的隔离临时根仍可用。JavaScript适配入口在调用引擎前执行同一检查，防止 `.metrics/` 和 mutation worker 写入可跟踪源码根。C#指标适配器仅读源并写显式报告，不改变其只读 `--root` 合同。

交接前执行 `node scripts/verify-artifact-hygiene.mjs --scope .gos/rd/initiatives/<initiative>`；AIDLC目录也应以其实际任务路径分别检查。它覆盖本任务未跟踪、未暂存及暂存路径。默认无参数仅检查暂存文件，由pre-commit消费；CI用 `--base-ref` 检查MR提交差量。检查失败时修正生产者输出根，旧原件沿保全规则处理，不自动移动或删除。

## 结果判读

- Crapper：逐函数要求 CRAP < 10。`--threshold 10` 只在大于 10 时失败，等于 10 仍不满足 ub-mode；需核对实际值。`--no-coverage` 只有复杂度，CRAP 为 N/A。
- Dryer：显式使用 `--threshold 0.8`，默认值为 0.82。退出 0 仅表示报告已生成；必须审查候选。默认只比较至少 4 行、20 个规范化节点的函数，空候选受此范围限制。
- Mutator：退出 2 表示基线失败，3 表示有存活变异；退出 0 也可能表示没有执行任何变异。核对 sites、killed、survived、uncovered；`--scan` 仅验证解析与位点发现。
- 区分安装可用、样本检查通过和产品验收。存活变异留原任务跟进；本次安装任务不改业务代码。

## C# 变异测试试点

使用独立的 [Stryker.NET 5.0.0](https://github.com/stryker-mutator/stryker-net/releases/tag/dotnet-stryker%405.0.0)，要求 .NET 10，许可证 Apache-2.0。安装仅写入项目忽略的 `.venv`：

```bash
dotnet tool install dotnet-stryker --version 5.0.0 --tool-path .agents/skills/ub-mode/.venv/stryker
```

先对本轮 `RUN` 执行上述生成前检查，再复制受测项目及完整 ProjectReference 闭包、构建配置和资源到该隔离根，保持相对路径；不复制凭据、业务运行配置或共享可写的 bin/obj。以隔离副本的原测试通过为前置，再从其测试项目目录执行：

```bash
"$TOOLS/../stryker/dotnet-stryker" --project Coffee.Settings.Domain.csproj \
  --mutate 'Entities/Settings/SettingsSnapshot.cs' --concurrency 2 \
  --reporter Json --reporter Html --output "$RUN/csharp-stryker"
```

`TOOLS` 是原仓库 `.agents/skills/ub-mode/.venv/bin` 的绝对路径，`RUN` 是上述已检查的本轮隔离根；示例仅变异 SettingsSnapshot，保留原测试项目全部测试。检查报告中的 Killed、Survived、NoCoverage、CompileError 与 Ignored；默认退出 0 不能证明所有变异被杀死。

若基线因 inotify 配额失败，可在单次测试及 Stryker 进程上设置 `DOTNET_USE_POLLING_FILE_WATCHER=1`，保留首次失败与重跑证据；不改系统配额或终止其他进程。[Microsoft 轮询监听说明](https://learn.microsoft.com/aspnet/core/fundamentals/file-providers?view=aspnetcore-10.0#watch-for-changes)。

C# 的原生 Crapper/Dryer CLI 仍不识别该语言；项目适配层复用其指标与相似度引擎，使用新鲜 LCOV，输出 PASS / REVIEW_REQUIRED / BLOCKED。入口：`.agents/skills/ub-mode/.venv/bin/python tools/ub-mode-csharp/check.py {crap|dry}`；按 `tools/ub-mode-csharp/README.md` 提供 root、output、源码范围及 crap 模式必需的 coverage。原试点证据保留于 `test-reports/tooling/ub-mode-20261026-plan/RESULT.md`；适配层证据见 `test-reports/tooling/ub-mode-csharp-20261026/`。
