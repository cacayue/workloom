---
name: safe-file-write
description: 用于写入长文档、长代码、多行配置时，防止 write 工具 JSON 参数截断。适用于生成 markdown、Vue SFC、JSON、YAML、计划文档等场景。
tags: [write, safety, chunked-write, long-content]
---

# Safe File Write

## 适用场景

- 创建新文件且内容 > 100 行
- 改写现有文件且变更 > 50 行
- 生成包含多个代码块、表格、嵌套结构的文档
- 前一次 write/edit 报错 `JSON parsing failed` / `Expected '}'`

## 执行流程

### 1. 预估内容规模

- 小文件（< 50 行）：直接 write
- 中文件（50-120 行）：write 后立即 read 验证
- 大文件（> 120 行）：**必须分块**

### 2. 分块写入标准流程

```bash
# Step 1: 写骨架
write(path, skeleton_only)  # 只写标题、章节标记、函数签名

# Step 2: 验证骨架
read(path)

# Step 3: 逐段填充
for each section:
  edit(path, append_section)
  read(path, verify_section)

# Step 4: 最终验证
read(path, full_content)
lsp_diagnostics(path)  # 如果是代码文件
```

### 3. 每次写入后必做

- `read` 回读文件，确认内容正确
- 如果是代码文件，运行 `lsp_diagnostics`
- 如果是文档，检查 doc-map 路径存在性

## 反模式（禁止）

- ❌ 一次性生成 200+ 行文件
- ❌ write 失败后不改方案继续重试
- ❌ 不验证文件内容就标记任务完成
- ❌ 为了"快"跳过分块流程

## 证据要求

完成标准：
- 文件存在且内容完整
- 代码文件通过 lsp_diagnostics
- 文档文件路径在 doc-map 中可路由
- 可给出复现命令（如 `cat path` / `pnpm check`）
