# Visual Answer

一个可迁移的视觉回复 Skill：统一触发、选图、核验和交付，按需输出 HTML、技术架构图、Mermaid 或可编辑 Excalidraw。

当前版本 **0.4.0**。来源于 0.1.0 候选，新增只读 PostgreSQL DDL 文档化工作流，复用现有四种渲染方式。原四个项目作为参考保存在[来源与许可记录](references/sources.md)，无需另外安装这些旧 Skill。

## 安装与使用

把整个仓库复制或克隆到宿主支持的 Skill 目录，保持目录名 `visual-answer`。例如支持 `.agents/skills` 的项目可使用：

```sh
git clone https://github.com/cacayue/visual-answer.git .agents/skills/thinking-and-planning/visual-answer
```

私有仓库需要当前用户有访问权限；凭据使用安全存储，避免写入 URL。已有目标目录时先检查本地改动，按确认的版本更新。宿主支持显式 Skill 调用时，使用 `$visual-answer`；其他宿主先读取 [SKILL.md](SKILL.md)。

自动发现与常驻使用分别验证。将[迁移说明](references/portability.md)中的常驻提示放入实际加载的规则入口，再用新会话检查。包内没有全局 Hook 安装器，也不会自动修改用户配置。

## 能力与运行前提

| 模式 | 包内内容 | 仍需准备 |
| --- | --- | --- |
| HTML 解释页 | CLI 与格式参考 | Node.js 20+ |
| Stack 结构图 | 模板、字体、通用图标、构建/截屏脚本 | Python；PNG 需要兼容浏览器截屏能力 |
| Mermaid 专用图义 | 官方 CLI 驱动、锁定依赖、四类可执行样例 | Node.js >=22.13.0、已准备的依赖及本地浏览器 |
| Excalidraw 可编辑图 | 官方场景 API、本地编辑器与 SVG/PNG 导出 | 同上；首次构建本地编辑器 |

缺能力时明确报告受影响产物；禁止静默下载、换格式或把未查看的图示标成完成。普通回复可使用 HTML；额外图示按问题选择。

准备扩展运行环境与实际命令见[执行约定](references/backends.md)。最终交付为 HTML，源文件及 SVG/PNG 保存在同一个固定资料目录；无需浏览器上传或下载。

## 数据库文档化

[数据库工作流](references/database-documentation.md)支持限定 PostgreSQL DDL 子集，生成版本化快照、数据字典、ER 与 HTML。只读静态文件，不连接数据库或执行 SQL。不支持的构造明确失败；EF/ORM、数据库直连、自动 Excalidraw ER 映射和增量同步留后续范围。

## 仓库结构

- [SKILL.md](SKILL.md)：唯一可发现入口。
- [选图规则](references/routing.md)：问题、视图与必须保留的含义。
- [执行约定](references/backends.md)：实际命令、能力预检与失败处理。
- [迁移与常驻规则](references/portability.md)：宿主部署及验收。
- `../../../servers/visual-answer-runtime/html/`、`../../../servers/visual-answer-runtime/stack/`、`../../../servers/visual-answer-runtime/diagrams/`、`../../../servers/visual-answer-runtime/database/`：复用的执行资产与许可证。

本仓库未设置原创编排内容的开源许可证。随附第三方内容保留各自的 MIT/OFL，详见[来源记录](references/sources.md)。
