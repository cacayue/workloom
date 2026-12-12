---
id: workloom-toolchain-and-ts
domain: engineering
baseline: Workloom
triggers: TSConfig TypeScript exports 跨包
enforced_by: review
---

# 定位跨包类型与运行时错误

先核对消费方的 workspace 依赖和生产入口，再对照包 exports、TSConfig 和 ESM 导入。用实际消费者构建验证值导入；类型检查成功不能证明产物可加载。详见[工具链手册](../../../../references/workloom-toolchain/README.md)。
