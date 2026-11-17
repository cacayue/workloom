# 验证记录

治理规则候选：`7c767e38e4a244605692fcb38d3dc7bd82233f04`。

| 检查 | 结果 |
| --- | --- |
| `python3 Reference/check-index.py --catalog` | exit 0；7 分组、46 项。未检查本地第三方源码完整性 |
| `python3 -m unittest discover -s Reference -p 'test_*.py' -v` | exit 0；15/15 通过 |
| 新增及修改入口的 Markdown 相对链接存在性 | 15 份文档、32 个链接有效；仅相对路径检查，不验证远端地址 |
| 根旧名称的直接消费者 | README、SourceProject/AGENTS 和测试已同步；历史迁移记录与来源副本保留原文 |
| `git diff --cached --check` | exit 0 |
| Issue 提交评论 | 第一组提交已回写并回读；完整提交及后续回写沿 Issue 评论查询 |

链接检查遍历根 README/AGENTS、docs 下 Markdown、ui-design 入口及 .agents 两份入口，解析 Markdown 链接，排除 URL 和纯锚点，并检查相对路径存在。

内容核对：所有开发绑定 Issue，每次 commit 回写；设计与普通讨论保持当前一套；批准绑定准确提交；正式正文按职责提炼；未决项留 Issue；参考材料和活动技能未迁移或改写。无占位子目录、流程引擎或产品源码布局。

## 尚未验证及恢复条件

- 新会话宿主自动发现 AGENTS.md：NOT_RUN。后续在各实际宿主新会话中核对根与子域加载，owner 为宿主维护者；本次只确认文件与引用。
- 远端代码可恢复：未 push，本地提交不能作为独立机器恢复证据。需要远端交接时由获授权执行者推送并回读。
- 产品运行、浏览器与人工业务验收：本次纯文档治理不适用，不声称产品功能通过。

[Issue #1](https://github.com/cacayue/workloom/issues/1)维护当前交接状态和完整提交评论。

## 分类目录补齐检查

- 41 份治理文档、113 个相对链接存在性检查通过。
- 参考 catalog 检查 exit 0；15 项单元测试通过。
- 原 IgnoreTests 增加 artifacts 两份入口可提交、运行输出被忽略的断言，验证通过。
- git diff --check 通过。新增分类目录含具体维护说明和局部规则，无空目录或虚构产品内容。
- 检查期间出现无关 amap-jsapi-skill 删除差量；未修改、恢复或暂存这些文件，本次限定提交治理路径。
- 宿主加载和产品运行边界沿上节；不因增加子域规则宣称宿主已加载。
