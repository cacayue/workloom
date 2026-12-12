# 新建或移动共享包

1. 确认符号归属及实际消费方。
2. 从 contracts 复制包结构而非业务定义。
3. 在 src/index.ts 选择根入口的公开符号。
4. 在消费方声明直接依赖；核心版本引用 catalog。
5. 继承根 TS 基线，确认 typecheck 能看到目标文件。
6. 运行 pnpm run check，核对包列表并从真实入口导入。
