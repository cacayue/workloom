---
milestone: M1.10
feature: foundation
status: done
ref: https://github.com/cacayue/workloom/issues/543
---
# 权限与工作目录选择

## 验收标准
- [x] 同时识别本次选择、默认来源和额外权限审批人。完全访问保留风险提示。
- [x] 按需查看路径和隔离说明，窄屏可操作。

## 执行步骤（Tasks）
- [x] 制作同构 Story，确认后复用权限菜单与工作目录控件，接入实际项目设置与本次请求。

## 验收证据
候选 A：Features/Thread/TiptapComposer 下 PermissionMenu、PermissionReadOnly、PermissionEmpty、PermissionPrevious。双主题 1440 和 400 宽度检查无横向溢出。键盘切换只读并还焦，重开后默认标记仍在完全访问。用户已确认候选 A，授权正式接入、合入里程碑和更新安装版。

正式接线：复用候选 A，默认来源读取项目覆盖或全局设置。UI 偏离声明：无。
隔离 Host + Chrome 实页：主目录键盘选中只读，切至只读工作树后仅保留只读选项；400px 窄屏和双主题核对。tokens:check、check 六项及 434 项测试通过。安装版待复验。

## 2026-12-26 独立复核（[归档与候选](m1.10-track-b-final.md)）

候选 A 已确认。全局完全访问风险可见，键盘切只读后回焦；项目只读覆盖与本次人工或自动审批可区分，全局未变。双主题 400px 可查完整路径和隔离首发说明。
