# CRUD 页面 UI 最佳实践

本文档记录 backoffice-admin CRUD 页面开发中的 UI/UX 最佳实践，基于实际修复案例总结。

## 翻译键路径规范

### 问题案例
```typescript
// ❌ 错误：使用了不存在的路径
columns: [
  {
    title: t('page.product.goods.displayName.goodsId'),  // 错误路径
    dataIndex: 'goodsId',
  }
]
```

### 正确做法
```typescript
// ✅ 正确：使用正确的嵌套路径
columns: [
  {
    title: t('page.product.goodsPage.displayName.goodsId'),  // 正确路径
    dataIndex: 'goodsId',
  }
]
```

### 规则
1. **路径结构**：`page.<domain>.<pageName>.<section>.<key>`
   - `domain`: 功能域（如 `product`, `saas`）
   - `pageName`: 页面名称（如 `goodsPage`, `tenantPage`）
   - `section`: 区块（如 `displayName`, `actions`, `query`）
   - `key`: 具体键（如 `goodsId`, `refresh`）

2. **验证方法**：
   ```bash
   # 检查翻译文件中是否存在该路径
   grep -r "goodsPage" src/web/apps/backoffice-admin/src/locales/langs/
   ```

3. **常见错误**：
   - 缺少 `Page` 后缀（`goods` vs `goodsPage`）
   - 路径层级错误（少一层或多一层）
   - 拼写错误

---

## 按钮样式规范

### 主要操作按钮

**规则**：主要操作（搜索、创建、提交等）必须使用 `type="primary"`

```vue
<!-- ✅ 正确：搜索按钮使用 primary -->
<a-button
  data-testid="goods-query-refresh-btn"
  type="primary"
  @click="handleRefresh"
>
  {{ t('page.product.goodsPage.actions.refresh') }}
</a-button>

<!-- ✅ 正确：创建按钮使用 primary -->
<a-button
  v-if="canCreateGoods"
  data-testid="goods-query-create-btn"
  type="primary"
  @click="handleCreateGoods"
>
  {{ t('page.product.goodsPage.actions.create') }}
</a-button>
```

### 次要操作按钮

**规则**：次要操作（取消、重置等）使用默认样式或 `type="default"`

```vue
<!-- ✅ 正确：取消按钮使用默认样式 -->
<a-button @click="handleCancel">
  {{ t('common.cancel') }}
</a-button>
```

---

## 查询栏对齐规范

### 问题案例

**症状**：搜索条件与搜索按钮垂直对齐不一致

**根本原因**：`QueryBar` 组件使用了 `items-end` 导致底部对齐

### 解决方案

**全局修复**（推荐）：
```vue
<!-- src/web/packages/@core/crud-primitives/src/query-bar/query-bar.vue -->
<div class="flex flex-wrap items-center gap-4">  <!-- 使用 items-center -->
  <slot name="fields" />
</div>

<div class="flex items-center gap-2">  <!-- 使用 items-center -->
  <slot name="actions" />
</div>
```

**局部修复**（特殊情况）：
```vue
<!-- 在特定页面覆盖样式 -->
<template #queryFields>
  <div class="flex items-center gap-4">
    <!-- 查询字段 -->
  </div>
</template>
```

---

## Ant Design 组件样式覆盖

### a-space 负边距问题

**问题**：`a-space` 组件默认使用 `margin-bottom: -8px` 来抵消子元素间距，在某些布局中会导致对齐问题。

**症状**：
- 查询条件与按钮垂直位置不一致
- 表单字段底部出现额外空白

**解决方案**：

```vue
<!-- ❌ 问题：默认负边距导致对齐问题 -->
<a-space wrap>
  <a-input />
  <a-select />
</a-space>

<!-- ✅ 解决：覆盖 marginBottom -->
<a-space wrap :style="{ marginBottom: 0 }">
  <a-input />
  <a-select />
</a-space>
```

**何时需要覆盖**：
1. 查询栏中的表单字段组
2. 工具栏中的按钮组
3. 任何需要精确垂直对齐的场景

**何时保持默认**：
1. 独立的表单区域
2. 卡片内容区域
3. 不需要与其他元素对齐的场景

---

## 翻译文本更新规范

### 场景：修改按钮文本

**步骤**：
1. 确定翻译键（不要修改键名，只修改值）
2. 同时更新所有语言文件
3. 保持键名不变以避免破坏现有引用

**示例**：

```json
// ❌ 错误：修改了键名
{
  "actions": {
    "refresh": "刷新",
    "search": "搜索"  // 新增键，破坏了现有引用
  }
}

// ✅ 正确：只修改值
{
  "actions": {
    "refresh": "搜索"  // 保持键名，只改值
  }
}
```

**必须同步更新的文件**：
- `src/web/apps/backoffice-admin/src/locales/langs/zh-CN/page.json`
- `src/web/apps/backoffice-admin/src/locales/langs/en-US/page.json`

---

## 验证清单

在提交 CRUD 页面修改前，检查以下项目：

### 翻译
- [ ] 所有翻译键路径正确（使用 `pageName` 而非简写）
- [ ] 中英文翻译文件同步更新
- [ ] 翻译键在实际文件中存在

### 样式
- [ ] 主要操作按钮使用 `type="primary"`
- [ ] 查询栏使用 `items-center` 垂直居中
- [ ] `a-space` 组件在需要时覆盖 `marginBottom`

### 功能
- [ ] 按钮点击功能正常
- [ ] 翻译文本正确显示
- [ ] 对齐效果符合预期

### 测试
- [ ] 现有测试通过（功能测试，非文案测试）
- [ ] 视觉回归测试（手动检查）

---

## 常见问题排查

### 翻译键不显示

**症状**：页面显示翻译键而非文本（如 `page.product.goods.displayName.goodsId`）

**排查步骤**：
1. 检查翻译键路径是否正确
2. 在翻译文件中搜索该键
3. 确认路径层级是否匹配

### 对齐问题

**症状**：查询条件与按钮垂直位置不一致

**排查步骤**：
1. 检查 `QueryBar` 组件是否使用 `items-center`
2. 检查 `a-space` 是否有负边距
3. 使用浏览器开发工具检查实际样式

### 按钮样式不一致

**症状**：主要操作按钮显示为默认样式

**排查步骤**：
1. 检查是否添加 `type="primary"`
2. 确认没有被其他样式覆盖
3. 检查 Ant Design 主题配置

---

## 参考实现

**标准 CRUD 页面**：
- `src/web/apps/backoffice-admin/src/views/saas/tenant/`
- `src/web/apps/backoffice-admin/src/views/product/goods/`

**核心组件**：
- `src/web/packages/@core/crud-primitives/src/query-bar/query-bar.vue`
- `src/web/packages/@core/crud-tenant/src/list-crud-layout/list-crud-layout.vue`
