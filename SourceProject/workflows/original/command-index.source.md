# RD Harness Command Index

所有命令从目标产品仓库根目录执行。`scripts/delivery-gates` 的 Python 命令统一通过
`uv run --project scripts/delivery-gates --locked` 执行，以加载锁定的
`jsonschema` 与 `cryptography` 依赖。命令只负责验证或生成声明的运行期证据；授权、提交、推送、合并和发布仍由对应阶段边界控制。

## Source recovery

跨仓引用先按 [management-documentation.md](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/references/management-documentation.md) 解析活动 Issue
指定的产品 checkout，再执行以下只读回读。`PRODUCT_ROOT` 必须来自当前 Issue / 本机仓库映射，命令不会猜测 `/opt` 或其他固定目录。

```bash
MANAGEMENT_ROOT=<management-checkout>
PRODUCT_ROOT=<issue-selected-product-checkout>
SOURCE=.agents/skills/rd-harness-auto/pm/SKILL.md

test -d "$MANAGEMENT_ROOT" && test -d "$PRODUCT_ROOT"
git -C "$PRODUCT_ROOT" rev-parse --show-toplevel
git -C "$PRODUCT_ROOT" remote get-url origin
git -C "$PRODUCT_ROOT" branch --show-current
git -C "$PRODUCT_ROOT" rev-parse HEAD
test -r "$PRODUCT_ROOT/$SOURCE"
printf 'canonical-source=%s\n' "$PRODUCT_ROOT/$SOURCE"
```

目标 checkout 或 source 缺失时返回 `BLOCKED` / `NEEDS_CONTEXT` 并记录恢复动作；不读取管理仓同名副本。需要建立本机映射时，使用现有管理仓初始化器的真实参数：

```bash
python "$MANAGEMENT_ROOT/scripts/init_repositories.py" \
  --management-repo "$MANAGEMENT_ROOT" \
  --product-worktree "<name>=$PRODUCT_ROOT"
```

该初始化命令只在缺少映射且已有本机写入授权时使用；来源校验仍执行上面的 Git 与文件回读。

## Artifact and flow checks

```bash
uv run --project scripts/delivery-gates --locked python \
  scripts/delivery-gates/shared/scripts/validate_aidlc_artifact_contract.py \
  --repo-root .

uv run --project scripts/delivery-gates --locked python \
  .agents/skills/rd-harness-auto/main-flow/scripts/check_main_flow.py \
  <main-flow.input.json> \
  --plan <unit-flow-map.json> \
  --domains <domain-map.input.json> \
  --require-domains \
  --product-root . \
  --management-root "$MANAGEMENT_ROOT"

uv run --project scripts/delivery-gates --locked python \
  .agents/skills/rd-harness-auto/main-flow/scripts/check_domain_map.py \
  <domain-map.input.json> \
  --main-flow <main-flow.input.json> \
  --plan <unit-flow-map.json> \
  --product-root . \
  --management-root "$MANAGEMENT_ROOT"
```

`check_main_flow.py` 与 `check_domain_map.py` 均为只读校验器；参数以各自 `--help` 输出为准。
绝对路径会 fail-closed；跨仓来源必须使用 `repo://` 引用并传入两个运行时根目录。
历史工件迁移使用：

```bash
uv run --project scripts/delivery-gates --locked python \
  .agents/skills/rd-harness-auto/main-flow/scripts/migrate_main_flow_refs.py \
  <legacy-main-flow.input.json> \
  --output <portable-main-flow.input.json> \
  --domain-input <legacy-domain-map.input.json> \
  --domain-output <portable-domain-map.input.json> \
  --product-root "$PRODUCT_ROOT" \
  --management-root "$MANAGEMENT_ROOT" \
  --product-commit <product-commit> \
  --management-commit <management-commit> \
  --legacy-product-prefix <legacy-product-prefix> \
  --legacy-management-prefix <legacy-management-prefix>
```

## Plan / Review / Develop / Acceptance

```bash
uv run --project scripts/delivery-gates --locked python \
  scripts/delivery-gates/shared/scripts/governed_aidlc_preflight.py \
  --initiative <initiative-id> \
  --repo-root .

uv run --project scripts/delivery-gates --locked python \
  scripts/delivery-gates/shared/scripts/governed_aidlc_verify.py \
  --initiative <initiative-id> \
  --repo-root . \
  --no-run-commands

uv run --project scripts/delivery-gates --locked python \
  scripts/delivery-gates/shared/scripts/governed_aidlc_verify.py \
  --initiative <initiative-id> \
  --repo-root . \
  --execution-policy local
```

`--no-run-commands` 只产生结构诊断并以非零状态结束。实际执行使用 `local` 或受保护的
`--authorization-attestation <external-json>`；CI/production 必须使用 `protected`。

## Release handoff

Release 先验证，再交接 Git；每个命令都需要对应的 `release-authorization`：

```bash
git status --short --branch
git diff --check
git diff --name-only
uv run --project scripts/delivery-gates --locked python \
  scripts/delivery-gates/shared/scripts/validate_aidlc_artifact_contract.py \
  --repo-root .
git add <authorized-paths>
git commit -m "<conventional-commit-message>"
git push origin <source-branch>
glab mr create \
  --source-branch <source-branch> \
  --target-branch <target-branch> \
  --title "<title>" \
  --description-file <mr-description.md>
```

Human 合并和部署后，使用 canonical `gstack-canary` Skill 的固定入口：

```text
/canary <deployed-url> --quick
```

完整 Release 结果必须记录 commit、push、MR、merge、deployment、canary 与 readback 状态；任一授权、路径或环境前置条件缺失即停止并标记 `BLOCKED`。
