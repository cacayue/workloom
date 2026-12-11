---
id: safe-file-write
domain: engineering
baseline: Workloom
triggers: JSON parsing truncation 长文档 写入 截断
enforced_by: review
---

# 分段写入长文件

先读原文并确定章节边界；分段写入，每段检查首尾，最后从头读回并检查 diff。若工具报告 JSON 截断，先确认实际落盘范围再续写，避免重复追加或覆盖已有工作。
