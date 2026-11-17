# 跨仓研发文档同步

本文件为 reference-only adapter。唯一 editable policy 是管理仓
[rd-documentation.md](https://github.com/66cafe/66cafe_development/blob/7f7673fc89e302fe289ff3b19e3930fb538ee91d/docs/workflows/rd-documentation.md)。
产品阶段执行源保持 `.agents/skills/rd-harness-auto/`；八阶段继续消费本路径。

## 固定来源与读取

- Repository: `https://github.com/66cafe/66cafe_development`
- resolvedRevision / M_PUBLISHED: `7f7673fc89e302fe289ff3b19e3930fb538ee91d`
- ruleRef: `docs/workflows/rd-documentation.md`
- SHA-256: `d7cd0517efed24e2f73ac70ca79d766e15327096c4a754aa97a5eb21efa9db40`
- 发布依据：[#238 merge](https://github.com/66cafe/66cafe_development/pull/238)。

从当前 Initiative 的 `issueRef`、仓库坐标或项目配置解析管理仓 checkout，
将其路径设为 `MANAGEMENT_REPO`；本机目录名不能推导仓库身份。
在线获取固定对象后，离线使用同一命令读取。以下命令只在摘要匹配后输出政策：

```bash
python3 - "$MANAGEMENT_REPO" <<'PY_SOURCE'
import hashlib, subprocess, sys
revision = "7f7673fc89e302fe289ff3b19e3930fb538ee91d"
path = "docs/workflows/rd-documentation.md"
expected = "d7cd0517efed24e2f73ac70ca79d766e15327096c4a754aa97a5eb21efa9db40"
result = subprocess.run(["git", "-C", sys.argv[1], "show", f"{revision}:{path}"],
                        capture_output=True)
if result.returncode or hashlib.sha256(result.stdout).hexdigest() != expected:
    sys.exit("FAIL_CLOSED: fixed management source unavailable or hash mismatch")
sys.stdout.buffer.write(result.stdout)
PY_SOURCE
```

缺 checkout、commit/object、文件或摘要不符时，依赖该政策的动作标记
`PENDING/BLOCKED`，记录错误和获取原 revision 的 retry 动作；禁止使用旧产品政策、
导入 Skill snapshot 或浮动 main 兜底。只读导出同样必须核对上述摘要。
版本升级须绑定新的发布决定、完整 commit/path/hash，不能静默漂移。

## 政策章节与执行边界

在核验后的政策中读取 `单一事实来源`、`八阶段同步`、`知识页维护`、
`入库步骤与状态`、`Git 状态记录`、`固定证据交接`、`同步失败与恢复`、
`单一编辑源与锁定读取`。本 adapter 不维护另一份政策表。

产品长期技术决定与现行基线的归属仍按 [`.agents/notes/README.md`](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/notes/README.md)；管理仓保留跨仓政策，产品笔记只引用其固定正文。

Stage Result 沿用 `Management Repository Documentation Synchronization`，
以 `resolvedRevision` / `sourceRefs` 记录本固定来源及摘要，并分别记录
`local`、`committed`、`pushed`、`merged`、readback、错误和 retry。
源不可读或同步失败时保留已完成产品阶段，只有真实远端写入且回读成功才能记为已同步。

## 正文传输

Markdown 正文使用结构化工具参数或 UTF-8 文件加 `--body-file`；避免经 shell 双引号插值传递反引号、`$()` 等内容。编辑前读取当前正文，只替换本次负责的段落；写入后比较预期正文与远端回读，退出码单独不足以确认内容。发现冲突或损坏时保留证据，按原文和当前并行更新做限定恢复。临时正文文件按仓库 hygiene 规则落位，并在成功回读后清理。

推荐触发：PM 在接受后检查 Issue 当前方案与长期知识；UI 在设计批准后检查设计
引用；Contract 在接受后检查长期架构决定；Plan/Review 在计划或授权变化后检查
Issue 当前方案和必要 Comment；Develop 在范围、阻塞或交接发生时检查 Issue；
Acceptance 在验收结论形成后检查 Issue 与已验证能力知识；Release 在最终交付后
检查 Issue、知识导航和交付引用。

## 记录、失败与恢复

Stage Result 的 `Management Repository Documentation Synchronization` 节逐项记录：
对象、触发依据、管理仓相对路径或 Issue ref、动作、`local`、`committed`、
`pushed`、`merged`、readback、错误和 retry。`local`、`committed`、`pushed`、
`merged` 分别表达不同事实，不得互相替代。

管理仓不可访问或网络失败不撤销已完成的产品仓阶段；保留产品仓阶段结论，并把
同步项标为未完成、记录错误和明确的 retry 动作。只有实际写入并回读确认的对象
才能记录为已同步。同步需要单独的管理仓写入、提交、push 或合并时，遵循管理仓
Issue-first 与人工授权边界。

## Source recovery and readback

跨仓引用执行时，使用活动 Issue 的 `Target Repository`、`Base Branch`、worktree 选择和本机仓库映射解析目标产品 checkout。工作树名称与机器绝对路径提供定位线索；Issue 与 Git 身份提供事实绑定。统一命令见 [command-index.md](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/rd-harness-auto/references/command-index.md)。

按以下顺序执行只读回读：

1. 读取管理仓 `docs/workflows/rd-documentation.md`，记录管理仓 URL、分支或 commit、相对路径和读取结果。
2. 读取产品 checkout 的 `git rev-parse --show-toplevel`、`git remote get-url origin`、`git branch --show-current` 和 `git rev-parse HEAD`。
3. 将请求的相对 source path 解析到产品 checkout，执行 `test -r <product-root>/<source>`，记录 canonical source 的绝对路径与产品 ref。
4. 目标 checkout、origin、branch、source path 或 source bytes 无法确认时返回 `BLOCKED` 或 `NEEDS_CONTEXT`，保留错误和 retry。禁止读取管理仓同名快照作为 fallback。
5. 来源解析只定位当前请求的文件；不遍历或预加载产品 `docs/`、`.agents/skills/` 或 Handbook。

Stage Result 的 readback 至少包含 `resolvedManagementRepository`、`resolvedRevision`、`productRepository`、`productRevision`、`sourcePath`、`accessMethod`、`status` 和 `retry`。管理仓同步的 `local`、`committed`、`pushed`、`merged` 分别回读；本地可读、已提交、已推送和已合并保持独立状态。
人工批准、开发/发布授权须回读对应 Issue Comment 和产品 `.gos` decision；
同步状态与 Project/阶段状态均不能推导授权。设计使用原 `uiRef` 与批准绑定，
管理仓写入、commit/push/merge 继续遵守各自 Issue-first 和人工授权边界。
