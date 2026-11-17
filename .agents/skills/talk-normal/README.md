# talk-normal：仓库本地版本

上游来源：[hexiecs/talk-normal](https://github.com/hexiecs/talk-normal)，基础版本 0.6.2，MIT 许可。
本地修订 `2026-11-12-compact` 将表达规则压缩为五条，并补入禁奉承与禁车轱辘话；上游效果数据仅对应上游提示词。

本仓库以本目录的 `prompt.md` 为生成源，安装流程见 [SKILL.md](SKILL.md)。
从仓库根运行 `bash .agents/skills/talk-normal/install.sh`，更新根 AGENTS 的标记块。
修改源后重新生成，并验证标记唯一、内容一致和块外规则保留。

更新上游时须审查并保留或明确替换本地修订，随后执行仓库 Skill 生命周期检查。
本次保留上游安装脚本；重复运行可能追加空白分隔行。
