---
milestone: M1.10
feature: bugfix
status: verifying
ref: https://github.com/cacayue/workloom/issues/536
---

# 项目目录失效后重新选择并保留原项目会话

## 验收标准

- [ ] 主目录失效时输入框、分支菜单提供重新选择项目目录；项目设置常驻更改入口。仅槽位失效不引导改绑主目录。
- [ ] 复用目录选择，确认后原子更新真实根目录和 Git 身份，保留项目 ID、配置与会话；刷新分支、技能、引用。
- [ ] 取消、无效目录、占用、重复登记或并发变更时原绑定不变，不静默迁移工作树。

## 执行步骤（Tasks）

- [x] 从项目更新契约接入 Host 校验和存储事务。
- [x] 复用现有控件和查询刷新机制，验证失效、恢复、拒绝和正常更改路径。

## 验收证据

原反例：项目迁移后旧目录变为软链接，分支和输入校验均返回 Runtime:WorktreeUnavailable。隔离 SQLite 与 Git 复现两处失败；选择软链接后读回真实目录、Git 身份、原 ID、main 和有效输入。重复、无效、过期变更均被拒绝。

pnpm run check 六项通过，pnpm test 43 文件 434 项通过。Chrome 连接隔离源码 Host：分支菜单重选后取消，输入框输入新路径确认，错误消失，分支自动恢复 main；项目设置显示新路径和常驻入口。UI 偏离声明：复用已有入口，无新增面板。待人工验证桌面原生选择器。原版在已有槽位且 Git 身份字符串变化时拒绝改绑。

### 有历史工作树时重新选择原目录

- [x] 用户确认后，旧根目录和旧 Git 公共目录分别解析到所选根目录和 Git 公共目录时，允许更新登记值。已有槽位且身份变化无法核实时仍拒绝。保留槽位，不自动切换或删除。
- [x] 在隔离 SQLite 中重放旧登记和 13 条失效槽位：原路径报 pathChanged，独立 Git 仓库报 unverifiedRepository，缺失目录报 directory，拒绝后绑定不变。重选原目录恢复分支，槽位逐项不变；旧请求报 ThreadBindingChanged。仅 Git 身份不符时返回 repositoryMismatch。
- [x] Chrome 读回桌面错误格式化函数的四类中英文提示。pnpm run check 六项通过，pnpm test 43 文件 434 项通过。安装版原生重选仍待验证。
