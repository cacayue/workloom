# Code Smells Reference

本文件提供《重构：改善既有代码的设计（第 2 版）》风格的轻量知识骨架。用于帮助模型把“现象”映射到“坏味道 + 可行重构手法”，不是机械判定表。

## 使用原则

1. 先看证据，再引用本表。
2. 若证据不足，只能写“possible / suspected”。
3. 优先给出适合的第一步重构动作，不要只报名字。

## 坏味道索引

### Long Function（过长函数）
- 典型信号：函数过长、分支过多、局部变量堆积、注释分段明显
- 常见误判：框架入口函数、拼装型函数、一次性脚本
- 常见重构：Extract Function, Replace Temp with Query, Introduce Parameter Object
- 第一反应：先找职责边界，而不是盲目按行数切

### Large Class（过大类）
- 典型信号：字段和方法很多、混合多种职责、对外暴露接口过宽
- 常见误判：DTO / Schema 定义、聚合根、配置对象
- 常见重构：Extract Class, Extract Interface, Move Function, Move Field
- 第一反应：找出最稳定的职责分组

### Duplicated Code（重复代码）
- 典型信号：相似控制流、复制粘贴、只改变量名或常量
- 常见误判：故意保持隔离的分叉实现、性能敏感分支
- 常见重构：Extract Function, Pull Up Method, Form Template Method
- 第一反应：先确认重复的是“知识”还是“语法”

### Feature Envy（依恋情结）
- 典型信号：一个函数大量读取别的对象数据、自身状态很少用
- 常见误判：查询组装器、mapper、序列化层
- 常见重构：Move Function, Extract Query
- 第一反应：看行为应该更靠近哪个数据拥有者

### Primitive Obsession（基本类型偏执）
- 典型信号：到处传 string / number / boolean 组合表达领域概念
- 常见误判：边界层、协议层、序列化输入输出
- 常见重构：Replace Primitive with Object, Introduce Parameter Object, Replace Type Code with Subclasses
- 第一反应：找哪些原始值组合在表达同一个业务概念

### Data Clumps（数据泥团）
- 典型信号：参数总是成组出现，多个函数重复接收相同参数集合
- 常见误判：短生命周期脚本、薄适配层
- 常见重构：Introduce Parameter Object, Preserve Whole Object
- 第一反应：判断这组数据是否已经是隐含对象

### Shotgun Surgery（霰弹式修改）
- 典型信号：一个小需求要改很多文件/分支/判断点
- 常见误判：目录级采样下的表面分散
- 常见重构：Move Function, Move Field, Combine Functions into Class, Consolidate Conditional Expression
- 第一反应：先找变化轴，再看变化应集中到哪里

### Divergent Change（发散式变化）
- 典型信号：一个类因不同原因不断被改，改动主题不一致
- 常见误判：真正的聚合协调器、门面层
- 常见重构：Extract Class, Split Phase
- 第一反应：按“变化原因”而非“技术层次”拆分

### Message Chains（消息链）
- 典型信号：`a.b().c().d` 一类链式穿透
- 常见误判：流式 API、查询 DSL
- 常见重构：Hide Delegate, Move Function
- 第一反应：确认是不是暴露了不该暴露的导航细节

### Middle Man（中间人）
- 典型信号：方法大多只是简单转发，没有增加语义
- 常见误判：防腐层、权限边界层、兼容层
- 常见重构：Remove Middle Man, Inline Function
- 第一反应：看这个中间层是否真的承担边界价值

## 重构手法速查

### Extract Function
- 适用：局部逻辑边界清晰、可命名
- 不适用：只是把连续几行强拆成无语义小块
- 风险：函数数量上升、命名质量差会更难读

### Extract Class
- 适用：字段/行为可以稳定分组
- 不适用：只是在原有混乱上平移代码
- 风险：拆分后协作边界更复杂

### Move Function
- 适用：行为明显更依赖另一对象的数据
- 不适用：只是为了“平均分布代码”
- 风险：错误迁移会增加耦合

### Introduce Parameter Object
- 适用：参数总成组出现，且有领域语义
- 不适用：临时拼凑、只用一次
- 风险：制造空壳对象

### Hide Delegate
- 适用：调用方不该知道深层导航细节
- 不适用：流式 DSL 本身就是链式接口
- 风险：门面过厚

## 提醒

- `confidence` 和 `severity` 不是一回事。
- 目录级扫描的跨文件判断默认降一档表述。
- 真正有价值的建议，通常是“先改哪里、为什么”，而不是列满术语。