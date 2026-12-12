# Workloom Agent 执行入口

## 全仓约束

- 从根到目标目录读取适用的 `AGENTS.md`。源码结构与调用链优先查 [CodeGraph](.agents/mcp/codegraph.md)，未索引、过期或需精确上下文时读源码。外部资料先查 [Reference](Reference/AGENTS.md)，未收录的上游先拉取再分析。
- 除 `DIRECT_FIX` 外，开发写入先绑定覆盖范围的工作项。主仓常驻 `milestone/<id>`，不得原地切分支；Track B 遵循[交付流程](docs/handbook/workflows/issue-driven-development.md)。按 [ADR 0021](docs/decisions/0021-arch-driven-local-pm.md) 管理本地工作项，GitHub 为单向镜像。
- 按[测试边界](docs/handbook/standards/engineering-and-writing.md#测试编写边界)先判目录再判授权。desktop 固定 4A，不设断言套件；核心包与治理脚本默认只跑已有测试。新增、修改、移动或删除测试须有覆盖文件与行为的授权。
- 新页面、面板、复杂弹窗或布局重构须经 [UI 设计](.agents/skills/workloom/workloom-ui-design/SKILL.md)，同构 Story 获人工签字后才接真实路由与 Host。
- 轨道不明先跑 `pnpm flow`；日常内环运行 `pnpm run check:fast`，跨包入口、PR 合入与里程碑收口运行 `pnpm run check && pnpm test`。长文件写入先看 `pnpm guidance retrieve safe-file-write`。
- 核对分支、HEAD 和未提交差量，保护他人改动和数据。凭据仅走安全存储或环境变量，不提交秘密、会话或私有数据。禁止 `--no-verify`。
- 涉 UI 签字、4B 写测、修改治理/放宽门禁、里程碑合入 `dev`、发布 `main`、破坏性操作及 `A1`/`A2` 人工验收终审须单独核对授权。在已锁定的构建型里程碑（`M1.x`）内，获切片交付授权后可连续完成建单、实施、独立 Verifier 验真转 `done`、提交、推送、PR（`Closes #N`）、合入 `milestone/<id>` 及已合入干净切片工作树清理；`A1`/`A2` 或显式待人工验收项保持 `verifying` 与 `Refs #N`。

## 目标与停止条件

- 先明确用户结果或工程不变量。满足约定验收和必检项后停止。补证前说明它会改变哪项决定；非必验缺口按影响、可达性和恢复成本决定是否继续，必验缺口仍列未完成。
- 优先处理已观察的反例，保留原路径、影响与处置人。替代路径通过不能关闭原问题。分别报告方案、实现、检查、场景实测、流程采用和人工签字中有证据的部分。
- 从目标验收转向独立机制研究、工具建设或治理扩展时，先交代原目标状态。说明反例或高影响风险、触发依据、现有手段不足、收益、维护成本与退役条件，超出授权先停在提案。

## 按任务读取

[规划](.agents/skills/plan/SKILL.md) · [实施](.agents/skills/build/SKILL.md) · [验证](.agents/skills/verify/SKILL.md) · [治理复盘](.agents/skills/evolve/SKILL.md) · [排障](.agents/skills/debug/SKILL.md)。

纯问答、直修或点名工具时直接进入任务。遇到“等等、没听懂、重讲一下”先停下补齐上下文。

[目录职责](docs/handbook/repository-layout.md) · [交付流程](docs/handbook/workflows/issue-driven-development.md) · [技能索引](.agents/skills/SKILLS_INDEX.md)。
