# pnpm 工作区与依赖

从报错文件最近的包清单开始，分别定位导入方、提供方和实际导入路径。

- **内部包**。用 `pnpm -r list --depth -1` 确认两端都在工作区。核对导入名、提供方 `name` 和消费方的 `workspace:*` 声明。根导入检查 `exports["."]`，子路径导入检查相应的 `exports` 键，再确认入口文件公开了目标符号。
- **外部包**。例如 `effect/Schema` 的依赖名是 `effect`，子路径是 `./Schema`。检查消费包是否直接声明 `effect`，用 `pnpm --filter <消费包名> list effect --depth 0` 核对已安装版本，再检查该版本的子路径导出。`import type` 也需要解析类型声明。
- **统一版本**。需要多个包共享外部版本时，在根工作区配置维护 `catalog`，各消费包分别声明 `"effect": "catalog:"`。运行期或公开接口用到的包列入 `dependencies`，包自身的编译和测试工具通常列入 `devDependencies`。
- **验证**。修改清单后运行 `pnpm install`，核对锁文件中受影响的 importer，再对实际消费包运行类型检查。CI 使用 `pnpm install --frozen-lockfile` 验证清单与锁文件一致。
