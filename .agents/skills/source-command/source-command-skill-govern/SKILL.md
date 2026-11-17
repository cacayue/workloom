---
name: "source-command-skill-govern"
description: "统一的 repo-local skill 生命周期入口。凡新增、更新、重命名 `.agents/skills/**`，都必须通过该命令串联 `skill-creator`、`local-skills-manifest`、`skills-index-updater` 与 `validate-skills.cjs`，禁止手动分散维护。"
---

# source-command-skill-govern

Use this skill when the user asks to run the migrated source command `skill-govern`.

## Command Template

# /skill-govern

统一治理仓库内的 skill 生命周期，避免出现“只改了 `SKILL.md`，但 allowlist、索引、验证链没有同步”的漂移状态。

## 何时使用

- 新建 repo-local skill
- 更新既有 skill 的 `SKILL.md`
- 调整 skill 名称、描述、资源结构
- 需要刷新本地 skill allowlist 或 `SKILLS_INDEX.md`

## 强制链路

1. 加载并使用 `skill-creator`
2. 在 `skill-creator` 流程内完成 skill 新建或更新
3. 刷新本地 skill allowlist：

```powershell
pwsh .agents/skills/local-skills-manifest/generate-manifest.ps1
```

4. 刷新 `.agents/skills/CATALOG.md`
   说明：此步必须通过 `skills-index-updater` 工作流完成，不要手工维护为主。
5. 运行校验：

```bash
node scripts/skills/validate-skills.cjs
```

6. 如果本次同时改了 handbook / onboarding 文档，再执行：

```bash
pnpm -C src/web verify:doc-map
```

## 完成定义

只有在以下条件同时满足时，skill 生命周期变更才算完成：

- skill 文件已更新
- allowlist 已刷新
- `SKILLS_INDEX.md` 已刷新
- `validate-skills.cjs` 通过
- 若改动 handbook，则 `verify:doc-map` 通过

## 禁止模式

- 直接编辑 skill 文件后结束会话
- 只更新索引，不更新真实 skill
- 只更新真实 skill，不更新 allowlist / index
- 跳过 `skill-creator` 直接做 ad-hoc skill 维护
