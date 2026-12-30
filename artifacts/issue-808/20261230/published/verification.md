# 项目设置恢复前后

2026-12-30 · [#808](https://github.com/cacayue/workloom/issues/808) · PR #809 · e83459d7f

隔离 Host、Chrome、未登录的本地 Codex，未发送模型请求。项目 A 恢复后在新浏览器上下文跟随全局默认值，项目 B 与全局设置未变。

## 恢复前：GPT-6.2-Sol · High · Auto

![恢复前：GPT-6.2-Sol · High · Auto](30-draft-project-before.png)

## 恢复后：GPT-6.3-Astra · Low · Read only

![恢复后：GPT-6.3-Astra · Low · Read only](34-fresh-draft-after.png)
