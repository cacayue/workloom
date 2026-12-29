---
id: staged-slice-and-knip
domain: engineering
baseline: Workloom / Node 24 / TypeScript 6
triggers: knip 孤立文件 分段切片 ignoreIssues 假读取
enforced_by: Knip check-knip.mjs
---
# 分段切片如何通过 Knip

## ❌ 禁止
不要在入口添加无消费者的 import 或 void 假读取。

## ✅ 现代做法
优先竖切：生产者与真实消费者同批接线。

## 例外边界
消费者必须后续交付时，在 knip.jsonc 的 ignoreIssues 上方写明
`// Issue #N / Slice X: 原因与销账条件`，只豁免具体文件和问题类型。

## A→B→C 验证与字典指针
接入消费者 → 同单删除豁免 → 运行 pnpm run check:knip。参见[离线规范](../../../../references/standards/README.md)。
