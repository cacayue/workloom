---
name: amap-jsapi-skill
description: 高德地图 JSAPI 2.0 开发参考。用于 Web 地图初始化、门店标记、覆盖物、地址解析、POI 搜索和路线规划；按场景读取示例与 API，并结合项目生命周期和安全配置实施。
metadata:
  upstream-tag: v1.1.0
  upstream-revision: 600de7834ff0c05a3c4b77a1448cd5835205b041
---

# 高德地图 JSAPI 2.0

按需求选择一个场景，先读场景示例，再读该场景涉及的 API。上游快照及本地适配见 [SOURCE.md](SOURCE.md)，原始入口见 [UPSTREAM_SKILL.md](UPSTREAM_SKILL.md)。

## 场景路由

| 任务 | 场景示例 | API 参考 |
| --- | --- | --- |
| 初始化、异步加载、销毁 | [map-init](references/map-init.md) | [map](references/api/map.md)、[foundation](references/api/foundation.md) |
| 缩放、中心、俯仰与旋转 | [view-control](references/view-control.md) | [map](references/api/map.md) |
| 门店与点标记 | [marker](references/marker.md) | [marker](references/api/marker.md) |
| 信息窗体与右键菜单 | [info-window](references/info-window.md)、[context-menu](references/context-menu.md) | [info-window](references/api/info-window.md)、[context-menu](references/api/context-menu.md) |
| 折线、区域、范围 | [vector-graphics](references/vector-graphics.md) | [vector-graphics](references/api/vector-graphics.md)、[tools](references/api/tools.md) |
| 基础与自定义图层 | [layers](references/layers.md)、[custom-layers](references/custom-layers.md) | [official](references/api/layers-official.md)、[standard](references/api/layers-standard.md)、[custom](references/api/layers-custom.md) |
| 地理编码与逆编码 | [geocoder](references/geocoder.md) | [geocoder](references/api/geocoder.md) |
| POI 搜索与输入提示 | [search](references/search.md) | [search](references/api/search.md) |
| 驾车、步行、公交与骑行 | [routing](references/routing.md) | [routing](references/api/routing.md) |
| 点击、拖拽、缩放事件 | [events](references/events.md) | [events](references/api/events.md) |
| 定位、天气、行政区、控件、分组与工具库 | 按具体能力选择 API | [geolocation](references/api/geolocation.md)、[services](references/api/services.md)、[other](references/api/services-other.md)、[controls](references/api/controls.md)、[overlay-group](references/api/overlay-group.md)、[common](references/api/common.md) |

## 实施约束

- 鉴权、密钥和代理先读 [项目安全说明](references/project-security.md)。上游 [security](references/security.md) 为版本化参考；其中简化代理示例需对照当前官方路由审查后使用。
- 核对目标应用、现有依赖与实际调用方。Vue 任务沿项目 Vue 规范执行，挂载后创建地图，卸载释放实例、事件及挂起加载结果。
- 核对坐标来源、坐标系及经纬度顺序。按需加载插件，保留加载失败与空结果的用户反馈；地图信息窗中的业务内容需安全渲染。
- API 参考是固定版本快照。实现前按任务核对当前官方文档和实际依赖版本；遇到冲突，记录差异后修正用法。
- 交付记录实际检查范围：静态检查、替身测试、真实地图、浏览器及 E2E 分别留证。缺凭据或网络条件时，标明未验证项。

66Cafe 的任务提示词、接入验证和宿主发现说明见 [Agent 使用指南](../../../docs2/handbook/guides/amap-agent-usage.md)。
