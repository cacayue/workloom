---
id: workloom-build-and-packaging
domain: engineering
baseline: Workloom
triggers: Vite build packaging 构建 打包
enforced_by: review
---

# 从构建产物验证入口

区分浏览器构建期与 Host 运行期配置，密钥只走 Host。使用现有 workspace 命令构建目标及依赖；从产物启动，读回版本、静态资源和一次业务结果。桌面安装包需要独立授权。
