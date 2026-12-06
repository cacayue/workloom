# 添加项目命令面板与宿主目录选择器设计说明（#246）

> 本设计已吸收 `codex/gpt-6.2-astra` (`reasoningEffort: medium`) 的全量只读技术审查意见，并完成 `http-server.ts` / `write-guard.ts` 边界核验。

## 1. T3 Code 对标与现状差距

| 维度 | T3 Code（`Reference/agent-runtimes/t3code`） | Workloom 现状（`add-project-dialog.tsx`） | 本方案目标 |
| --- | --- | --- | --- |
| 承载形态 | 命令面板视图栈（`CommandPaletteContent`） | 传统表单弹窗 + `@base-ui/react/tabs` | 命令面板视图栈（`CommandPaletteFrame` + `AddProjectPalette`） |
| 目录选择 | `filesystem.browse` 实时列目录 + 过滤 + Tab 补全 | 手工输入绝对路径文本 | 独立 `filesystem.browseDirectories` 实时列目录 + 过滤 + Tab 补全 |
| 新建项目 | 单行名称 + 项目目录预览 + 选项行 | 手工输入父目录与项目名 | 单行名称 + 默认项目根目录预览 + Git 开关（任意位置新建走浏览页「创建并添加」） |
| 已归档项目 | — | 折叠在底部 `<details>` | 来源页独立分组直达项目设置恢复 |
| 键盘闭环 | `↑↓` / `Enter` / `Ctrl+Enter` / `Tab` / `Backspace` / `Esc` / IME | 仅基础表单提交 | 逐视图明确键盘语义与 IME/焦点/pending 保护 |

## 2. 后端契约与安全边界（Dev 阶段实施）

### 2.1 独立契约 `filesystemContract.browseDirectories`

新增 `packages/contracts/src/workspace/filesystem-contract.ts`，挂载至 `GET /api/filesystem/directories`：

- **只拆一次原则**：客户端按宿主分隔符拆出「待枚举完整目录 `directoryPath` + 客户端过滤末段 `filterQuery`」；API 仅接收完整目录 `path?: string`（缺省返回宿主默认目录），服务端**不再**对输入取 `dirname`。
- **结构化状态响应**：
  ```ts
  export type DirectoryBrowseStatus = "ready" | "missing" | "notDirectory" | "unreadable";

  export interface DirectoryBrowseResult {
    readonly status: DirectoryBrowseStatus;
    readonly currentPath: string;
    readonly canonicalPath?: string;
    readonly parentPath: string | null;
    readonly separator: "/" | "\\";
    readonly defaultRoot: string;
    readonly projectsRoot: string; // 新建项目默认根目录（如 ~/Workspaces）
    readonly entries: readonly { readonly name: string; readonly fullPath: string }[];
    readonly incomplete?: boolean;
  }
  ```
- **错误与状态约束**：
  - 非法输入（含 `\0`、相对路径、非本平台路径、超长）→ `400`；接口返回的合法 `fullPath` 必须可再次传回；
  - `missing` / `notDirectory` / `unreadable` 均禁止确认提交，严禁把 `unreadable` 伪装为 `missing` 诱导创建目录；
  - 意外 I/O 失败返回错误态，不伪装成 `ready` + 空列表。

### 2.2 根目录、`~` 展开与 symlink 保护

- **根目录策略分层**：浏览允许 `/`；`createProject` 保持 `nonRootPath` 且要求父目录可写；`registerProject` 新登记显式禁止根目录（含指向根的 symlink 别名），但不改动共享 `directory()` 以兼容既有项目复检。
- **`~` 展开**：仅在浏览、登记、创建入口展开独立 `~` 与宿主 `~/…`；先拒绝相对路径与 `\0`，绝不以进程 `cwd` 补全。
- **symlink 并发保护**：跨请求共享全局在途计数器（上限 `2`），仅在底层 `stat` Promise 真正 settle 后释放名额；超时或请求取消后跳过剩余链接并置 `incomplete: true`。
- **来源校验**：`http-server.ts:95` 监听 `127.0.0.1`，但 `write-guard.ts:5` 放行 `GET`；须为 `/api/filesystem/directories` 增加显式来源校验（拒绝 `sec-fetch-site === "cross-site"` 及非 loopback `origin`）。客户端隐藏 `.` 目录仅为 UX 降噪，不作权限边界。

## 3. 前端视图栈与键盘状态机

### 3.1 视图流转

- `sources`（默认入口）：搜索框（输入 `/` 或 `~/` 自动切入 `browse`）+ 分组「来源」（`本地文件夹`、`新建项目`）+ 可选分组「已归档项目」（有归档项目时展示）。
- `browse`（本地文件夹浏览）：顶部 `←` + 路径输入框 + 右侧主按钮（`添加` 或在合法非根目录输入全新目录名且零候选匹配时动态切换为 `创建并添加`）；列表顶部非根且无过滤词时提供 `..`，目录行按 `projects` 标记「已添加 / 已归档」徽标。
- `new-project`（新建项目）：顶部 `←` + 项目名输入框 + 右侧主按钮（`创建` + `Enter` / `Ctrl Enter`）；不再暴露「父目录」概念，直接展示基于 `projectsRoot` 的项目目录预览（如 `~/Workspaces/<项目名>`）+「初始化 Git 仓库」（默认开启）。

### 3.2 逐视图键盘语义

| 视图 | `Enter` | `Ctrl/⌘+Enter` | 返回与草稿 |
| --- | --- | --- | --- |
| `sources` | 激活高亮来源；归档行进入对应项目 ID 设置 | 无动作 | 根视图无上层可退 |
| `browse` | 高亮目录或 `..` 时导航；无高亮且输入目标已确认时登记（或零匹配新目录名时「创建并添加」） | 登记/创建并添加**输入所指目录**（不操作高亮项） | `←` 回 `sources`；`..` 回文件系统父目录 |
| `new-project` | 高亮选项行时切换 Git；否则创建 | 表单合法时创建 | `←` 回 `sources` |

### 3.3 防错位与细节约束

- **跨目录不保留旧行**：请求新目录期间清空旧列表并禁用提交/补全，同目录仅改过滤词不触发新请求；高亮按稳定项 ID 维护。
- **提交目标解析**：有尾分隔符取本次 `ready` 响应的 `currentPath`；无尾分隔符仅当存在精确目录项匹配才可提交，纯模糊匹配不提交，绝不回退提交父目录。
- **按键护栏**：
  - `Backspace` 仅在「空输入 + 子视图 + 非重复按键 + 非 IME 组合」时返回上层；
  - `Tab` 仅在路径输入框光标位于末尾、无选区且存在有效前缀增量时接管（写回原始目录名），`Shift+Tab` 始终保留原生焦点移动；
  - `Space` 在文本输入框中只输入空格，焦点位于开关/复选控件时才切换；
  - IME 组合态屏蔽 `Enter`/`Tab`/`Backspace`/`Esc` 触发动作与弹窗关闭；pending 提交期禁止关闭与重复提交。
- **判重与归档冲突**：目录行徽标仅作提示，最终由服务端按 `realpath` 裁决；已归档项目始终通过项目 ID 引导至设置恢复，不自动恢复或重复创建。
