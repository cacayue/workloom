# 锚点规范

文档里每个位置都写成 `文件:行号（符号名）`。这一页说明怎么保证它可信。

## 为什么行号不可靠

行号会随上游任何一次编辑漂移，符号名不会。所以：

- 符号名是身份，行号是索引。
- 读者应能用符号名重新定位。
- 校验脚本只能证明「此刻」成立，不能证明永久成立。

## 记录规则

1. **相对路径**，从参考项目的源码根起算。不写绝对路径，不写 `./`。
2. **行号指向符号声明行**，不指向调用点。调用点会随重构移动。
3. **一个锚点表达一个事实**。不要写 `:100-200` 去覆盖一大片逻辑，
   除非那真的是一段不可分割的处理。
4. 同一行内重复引用同一文件时，后续可写成 `:行号`；跨行或跨表格行须重写路径。

正例：

```
orchestration-v2/EventSink.ts:763（commitCommand）
packages/contracts/src/orchestrationV2.ts:3821（ORCHESTRATION_V2_WS_METHODS）
```

反例：

```
apps/server/src/orchestration-v2/Orchestrator.ts  # 没有行号也没有符号
./apps/server/src/bin.ts:1                        # 路径带了 ./
:1-16414                                          # 覆盖整个文件
```

## 怎么当场验证

单点：

```bash
sed -n '763p' apps/server/src/orchestration-v2/EventSink.ts
```

按符号找：

```bash
grep -n 'const commitCommandEffect' apps/server/src/orchestration-v2/EventSink.ts
```

注意 shell 引号：模式里含 `!` 时会触发历史展开，用单引号包裹，或改用
不会命中的替代写法。

批量：[verify-anchors.mts](../scripts/verify-anchors.mts)。
## 行号漂移了怎么办

- 先按符号名重新定位。
- 如果符号也改名了，说明这一层可能被重构过。不要只改数字，要重读该段并
  确认结论是否仍成立。
- 重构跨度大时，在文档里换一个新的「核对日期」，而不是保留旧日期。

## 引用上游文档时

- 指向上游 `docs/` 的条目可以保留路径，但要说明它属于哪个提交。
- 不要把上游文档当作本仓的结论。上游文档描述的是设计意图，源码可能有偏差。
  两者不一致时以源码为准，并在文档里注明差异。
