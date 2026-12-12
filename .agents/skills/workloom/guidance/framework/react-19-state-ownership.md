---
id: react-19-state-ownership
domain: framework
baseline: Workloom / Node 24 / TypeScript 6
triggers: react 状态 派生 effect 同步
enforced_by: react/set-state-in-effect
---

# 让交互状态只有一个所有者

## ❌ 禁止

不要用 Effect 把 props 抄进第二份 state。

## ✅ 现代做法

渲染时派生展示值，事件处理器更新真正的状态。

示例：

```ts
const selected = items.find(item => item.id === selectedId);
```

## 例外边界

外部订阅涉及同步时使用 Effect 并提供清理函数。

## A→B→C 验证与字典指针

A. 检查谁拥有可写状态。

B. 验证触发一次选择及取消。

C. 核对核对视图和实际提交值。

涉及工作区改动时，从仓库根目录执行：

```sh
pnpm run check
```

按实际运行时查[离线规范目录](../../../../references/standards/README.md)。

展示状态需要颜色时，沿用 Tailwind v4 的语义变量，不把另一套颜色映射写进组件状态。
