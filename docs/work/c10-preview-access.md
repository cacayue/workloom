---
milestone: M1.10
feature: bugfix
status: done
ref: https://github.com/cacayue/workloom/issues/715
---

# 工作区预览随项目授权失效

## 验收标准

- [x] 项目权限或根变化后旧预览失效，恢复后重新打开，其他项目正常。
- [x] 文件入口统一排除 Git 元数据，保留源码读取。

## 执行步骤（Tasks）

- [x] 同步 Host 撤销、读取通知与界面缓存；隔离验证 C10、C07，运行全检和既有测试后交独验。

## 验收证据

- 基线 8dcffa3b，C10 首败：归档恢复后旧预览仍可读，普通文件入口未统一限制 Git 元数据。范围限工作区读取与失效，不改变线程归档语义。
- 隔离 Host、两个合成项目：归档恢复、策略撤权再授权、根迁出迁回期间均未访问旧链接。三组旧链接均 404，新预览和另一项目均 200。可变授权方通过 subscribeRevocations 同步通知撤权。
- 普通读取与交互预览对指向 Git 元数据的合成链接均返回 403；直接读取元数据 403，正常 HTML 和 .gitignore 200。
- 隔离 Chrome 加载 desktop 构建，连接真实 Host，预置双项目文件标签。归档通知仅含目标会话；目标标签从 1 到 0，预览 iframe 移除，另一项目仍为 1。线程流重连后提示消失。
- C07：已有受控 Provider 同一模型，归档启动返回 409 Runtime:WorktreeUnavailable，启动队列为空；恢复后返回 200，驱动收到对应任务。
- 首次门禁 C12 提示可选键规范，改用 exactOptional 后 pnpm run check 六项通过，pnpm test 43 文件、436 项通过。

### 独立验收 · dac5a39b

真实隔离 Host 22/22 通过。归档时受控模型收到零任务，恢复后同一模型可执行。归档、撤权和根变化后旧预览失效，新预览与无关项目正常。打包 Electron 44.10.1 确认只清目标标签和 iframe。桌面探针 7/8：渲染代理不转发定位专用头，返回 404 而非预期 403；核对正式 desktop:reveal 经 bridge 直连 Host，对应请求按策略返回 403。可变权限通过注入授权方验证。证据：Workloom/architecture-46/ind-715/report.md。
