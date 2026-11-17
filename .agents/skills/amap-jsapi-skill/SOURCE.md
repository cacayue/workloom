# 来源与本地适配

- 来源：[AMap-Web/amap-skills](https://github.com/AMap-Web/amap-skills)。
- 固定标签：[v1.1.0](https://github.com/AMap-Web/amap-skills/tree/v1.1.0)。
- 固定 revision：`600de7834ff0c05a3c4b77a1448cd5835205b041`。
- 原始目录：`amap-jsapi-skill/`。
- 用户提供包：`Demos/amap-jsapi-skills-v1.1.0/amap-jsapi-skill/`。
- 管理任务：[#468](https://github.com/66cafe/66cafe_development/issues/468)。

导入前，本地包的 34 个文件与上述 revision 的 Git blob SHA-1 全部一致。逐文件 SHA-256 与安装位置保存在 [source-manifest.json](source-manifest.json)。

## 版本与许可事实

分发标签为 `v1.1.0`，原始 `SKILL.md` 属性表中的内容版本为 `1.0.0`。保留两个事实，不改写上游版本。

原始入口声明 `license: MIT`。该标签的文件树与本地包均未附独立 LICENSE，GitHub 仓库元数据的 license 为 null。本次保留原始声明，未补写版权主体或许可证文本。后续对外分发前核实并补齐上游许可通知。

## 本地维护源

- `SKILL.md`：项目适配入口，补 YAML 元数据与按场景阅读路由。
- `references/project-security.md`：本项目凭据及代理适配说明。
- `SOURCE.md` 与 `source-manifest.json`：来源、导入摘要与安装映射。
- `UPSTREAM_SKILL.md`：原 `SKILL.md` 的字节保全副本；其相对引用仍指向原 references。
- 其余 `references/` 文件：保持本次导入原文。

更新时沿仓库 Skill 生命周期与 external-skill-updater 流程操作。先确定上游 revision 并审查差量，再保留本地入口、安全说明和来源记录。重新计算原始文件摘要，刷新 allowlist、索引并验证；宿主加载单独验证。
