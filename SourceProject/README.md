# 软件工程参考库

本目录保存从原工程提炼的规范、流程、工具和案例。
参考资料不自动成为 MyAgent 的执行政策。
来源版本与逐项处置见 [SOURCES](SOURCES.md)。

## 阅读顺序

1. 阅读 [工程底座](handbook/README.md)。
2. 阅读 [任务流程](workflows/README.md)。
3. 阅读 [技能治理](skills/README.md)。
4. 按需查看 [工程工具](tooling/README.md) 和 [案例](examples/README.md)。

## 资料身份

- 提炼稿：描述可借鉴的方法，并标明适用范围。
- `*.source.md`：来源版本的阅读副本；相对链接转为来源链接。
- `tooling/repo/`：原始脚本和测试，按工具说明判断可执行性。
- 原 `.gos/`、`.config/`、`.agents/`、`docs2/`：本地原始快照，不整体交付。

原件保留本地；秘密值、会话和运行状态不迁入精选目录。
来源链接可能需要访问权限，本轮未验证远端可达。

## 检查

```bash
python3 Reference/check-index.py --catalog
python3 -m unittest discover -s Reference -p 'test_*.py' -v
node --test SourceProject/tooling/repo/scripts/skills/validate-skills.test.cjs
```

完整迁移结果见 [MIGRATION](MIGRATION.md)。
