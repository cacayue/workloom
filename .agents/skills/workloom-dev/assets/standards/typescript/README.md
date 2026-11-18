# TypeScript 官方离线专题

源自 Microsoft 的 TypeScript Handbook 和 TSConfig Reference。固定提交、原文位置与许可见[来源清单](../SOURCE.json)。文档版本用于定位资料；选项能否使用以目标的 TypeScript 版本和实际配置为准。

| 场景 | 读什么 |
| --- | --- |
| 类型是怎样检查的 | [基础](handbook/basics.md) · [日常类型](handbook/everyday-types.md) · [类型收窄与可辨识联合](handbook/narrowing.md) |
| 描述公开接口 | [函数](handbook/functions.md) · [对象类型](handbook/object-types.md) · [类型声明](handbook/type-declarations.md) |
| 从既有类型推导 | [泛型](handbook/generics.md) · [keyof](handbook/keyof.md) · [typeof](handbook/typeof.md) · [索引访问类型](handbook/indexed-access-types.md) · [条件类型](handbook/conditional-types.md) · [映射类型](handbook/mapped-types.md) · [模板字面量类型](handbook/template-literal-types.md) |
| 对齐共享包、Host 和前端的模块解析 | [模块概览](handbook/modules.md) · [模块理论](handbook/modules-theory.md) · [选择编译选项](handbook/compiler-options.md) · [module](tsconfig/module.md) · [moduleResolution](tsconfig/moduleResolution.md) · [verbatimModuleSyntax](tsconfig/verbatimModuleSyntax.md) |
| 严格检查与空值语义 | [strict](tsconfig/strict.md) · [strictNullChecks](tsconfig/strictNullChecks.md) · [useUnknownInCatchVariables](tsconfig/useUnknownInCatchVariables.md) · [exactOptionalPropertyTypes](tsconfig/exactOptionalPropertyTypes.md) · [noUncheckedIndexedAccess](tsconfig/noUncheckedIndexedAccess.md) |
| 检查、转译和运行的分工 | [isolatedModules](tsconfig/isolatedModules.md) · [erasableSyntaxOnly](tsconfig/erasableSyntaxOnly.md) · [noEmit](tsconfig/noEmit.md) · [target](tsconfig/target.md) · [lib](tsconfig/lib.md)；要核对实际执行，再读 [Node.js 类型剥离](../node-24.22.3/typescript.md#type-stripping)。 |

**Workloom 阅读顺序：**外部请求、SQLite 读回和 Provider 消息先走运行时解码；类型收窄用于已知或已解码的数据。编译配置要区分类型检查、模块解析和生成产物；Node 能启动一个文件并不能替代项目类型检查。

文档采用 [CC BY 4.0](LICENSE)，其中示例代码保留上游 [MIT 许可文本](LICENSE-CODE)。保留英文正文，移除网站前言元数据并适配链接与排版。未随包收录的参考链接指向上游。
