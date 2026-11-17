---
name: vben-token-map-66cafe
description: '66cafe 主题到现有 Vben CSS vars 的映射规范（data-theme + dark 组合）'
---

# 66cafe Tokens Mapping → Vben CSS Variables

目标：不创造第二套语义名，直接把 66cafe 写进既有 vars，从而自动驱动 Tailwind 与 AntDV。

## Selectors（必须）

- 主题预设：`html[data-theme="66cafe"]`
- 深色组合：`html.dark[data-theme="66cafe"]`

## Default preset（html[data-theme="66cafe"]）

- --primary: #D4A76A
- --foreground: #F5F5F5
- --background: #290000
- --background-deep: #3D0A0B
- --card: #482312
- --popover: #482312
- --border: rgba(245,245,245,0.14)
- --overlay: rgba(0,0,0,0.55)
- --success: #10B981
- --warning: #F59E0B
- --destructive: #EF4444
- --radius: 0.75rem

## Dark preset（html.dark[data-theme="66cafe"]）

- --primary: #C2975A
- --foreground: #F8F8F8
- --background: #290000
- --background-deep: #140000
- --card: #3D0A0B
- --popover: #3D0A0B
- --border: rgba(255,255,255,0.16)
- --overlay: rgba(0,0,0,0.62)
- --success: #10B981
- --warning: #F59E0B
- --destructive: #EF4444
- --radius: 0.75rem

## Anti-patterns

- 不要把 gold 当大面积背景（强调色会失去价值）
- 不要在页面里直接写 hex 主色；必须回到 CSS vars
- 不要新增第二套暗黑机制（只用 html.dark）
- 不要全局覆盖 AntDV；优先 ConfigProvider tokenTheme
