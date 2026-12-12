# TypeScript 项目覆盖与模块解析

在导入文件所属包中使用项目安装的编译器。遇到“根检查通过，编辑器仍报错”时，先确认消费包有类型检查脚本，再按顺序核对以下证据。

1. 用 `pnpm exec tsc --version` 与编辑器选用的版本对照。用 `pnpm exec tsc -p tsconfig.json --showConfig` 确认最终的编译配置。使用项目引用的应用应选择包含该文件的子项目配置。
2. 用 `pnpm exec tsc -p tsconfig.json --listFilesOnly` 查找报错文件。遗漏时检查 `include`、`exclude` 和项目引用。
3. 用 `pnpm exec tsc -p tsconfig.json --traceResolution` 跟踪失败的导入，检查实际查找的包、匹配的导出条件及声明文件。Node 和 Vite 的模块解析选项分别按目标执行环境确定。
4. 类型导出变更后运行直接消费方的类型检查。值导出还需在实际 Node 入口加载或通过消费方 Vite 构建验证。
