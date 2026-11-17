# Anthony Fu 编码规范（Antfu Coding Standards）

> 本文档整合 Anthony Fu 的编码偏好与最佳实践，适用于 `src/web/**` 前端代码。
>
> **真相源（Source of Truth）**：本文档基于已安装的 antfu skills 集合。
>
> **适用范围**：Vue 3 + Vite + TypeScript + pnpm monorepo 项目。
>

---

## 0. 技能来源与安装

本项目已安装以下 Anthony Fu 技能集合：

- `antfu` - Anthony Fu 的工具链与约定偏好
- `vue` - Vue 3 核心（响应式、组件、Composition API）
- `vue-best-practices` - Vue 3 + TypeScript 最佳实践
- `vue-router-best-practices` - Vue Router 最佳实践
- `vue-testing-best-practices` - Vue 测试最佳实践
- `vite` - Vite 构建工具配置与插件
- `vitest` - Vitest 单元测试框架
- `pinia` - Pinia 状态管理
- `vueuse-functions` - VueUse 组合式工具集

**安装命令**（已完成）：
```bash
pnpx skills add antfu/skills --skill='*'
```

---

## 1. 代码组织（Code Organization）

### 1.1 单一职责原则

- **规则（MUST）**：每个源文件应有清晰、专注的作用域/目的。
- **证据**：`.agents/skills/antfu-ecosystem/antfu/SKILL.md`
- **验证**：代码审查时检查文件职责是否单一。

✅ **正例**：
```ts
// src/composables/useTenantTable.ts - 只负责租户表格逻辑
export function useTenantTable() {
  // 查询、分页、删除逻辑
}
```

❌ **反例**：
```ts
// src/views/tenant/index.vue - 混合了 API 调用、状态管理、UI 渲染、权限判断
```

### 1.2 拆分大文件

- **规则（SHOULD）**：当文件变大或处理过多关注点时，拆分文件。
- **证据**：`.agents/skills/antfu-ecosystem/antfu/SKILL.md`
- **验证**：新文件与手写源码单文件不超过 400 行（建议），最大 800 行。生成代码（`api-client`、类型生成物）与测试夹具（fixtures、mock 数据）不适用此阈值。

### 1.3 类型分离

- **规则（MUST）**：始终将类型和接口分离到 `types.ts` 或 `types/*.ts`。
- **证据**：`.agents/skills/antfu-ecosystem/antfu/SKILL.md`
- **验证**：检查是否存在独立的类型文件。

✅ **正例**：
```ts
// types/tenant.ts
export interface Tenant {
  id: string
  name: string
}

// composables/useTenantTable.ts
import type { Tenant } from '../types/tenant'
```

### 1.4 常量提取

- **规则（SHOULD）**：将常量移至专用的 `constants.ts` 文件。
- **证据**：`.agents/skills/antfu-ecosystem/antfu/SKILL.md`

✅ **正例**：
```ts
// constants/tenant.ts
export const TENANT_STATUS = {
  ACTIVE: 'active',
  INACTIVE: 'inactive',
} as const
```

---

## 2. 运行时环境（Runtime Environment）

### 2.1 优先同构代码

- **规则（SHOULD）**：编写运行时无关的代码，可在 Node、浏览器、Worker 中运行。
- **证据**：`.agents/skills/antfu-ecosystem/antfu/SKILL.md`

### 2.2 明确运行时指示器

- **规则（MUST）**：当代码特定于环境时，在文件顶部添加注释。
- **证据**：`.agents/skills/antfu-ecosystem/antfu/SKILL.md`

```ts
// @env node
import fs from 'node:fs'

// @env browser
const userAgent = navigator.userAgent
```

---

## 3. TypeScript 规范

### 3.1 显式返回类型

- **规则（SHOULD）**：尽可能显式声明返回类型。
- **证据**：`.agents/skills/antfu-ecosystem/antfu/SKILL.md`

✅ **正例**：
```ts
export function useTenantTable(): UseTenantTableReturn {
  // ...
  return { data, loading, error }
}
```

### 3.2 避免复杂内联类型

- **规则（MUST）**：将复杂类型提取为专用的 `type` 或 `interface` 声明。
- **证据**：`.agents/skills/antfu-ecosystem/antfu/SKILL.md`

❌ **反例**：
```ts
function foo(): { id: string; name: string; items: Array<{ id: number; value: string }> } {
  // ...
}
```

✅ **正例**：
```ts
interface FooResult {
  id: string
  name: string
  items: FooItem[]
}

interface FooItem {
  id: number
  value: string
}

function foo(): FooResult {
  // ...
}
```

### 3.4 不用 `any` 逃逸类型

- **规则（MUST）**：不写 `any`。外部数据边界先用运行时校验或 schema 收窄为具体类型，再在内部按已收窄的类型使用。确实无法判定的第三方类型写 `unknown`，在使用处收窄。需要说明的例外写在紧邻注释里，注明上游契约缺口。
- **证据**：ESLint 将 `@typescript-eslint/no-explicit-any` 保持 off（存量 2000+ 处，一次性开启会淹没真实缺陷），因此该约束由评审与本节承载，不靠 lint 强制。
- **验证**：本次 diff 不新增 `any`、`as any`、`<any>`；例外处有对应注释与上游契约引用。

### 3.5 TypeScript 配置

- **规则（MUST）**：使用严格的 TypeScript 配置。
- **证据**：`.agents/skills/antfu-ecosystem/antfu/SKILL.md`

```json
{
  "compilerOptions": {
    "target": "ESNext",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noEmit": true
  }
}
```

---

## 4. 注释规范（Comments）

### 4.1 避免不必要的注释

- **规则（SHOULD）**：代码应自解释。
- **证据**：`.agents/skills/antfu-ecosystem/antfu/SKILL.md`

❌ **反例**：
```ts
// 获取租户列表
const tenants = await getTenants()
```

### 4.2 解释"为什么"而非"如何"

- **规则（MUST）**：注释应描述推理或意图，而非代码做什么。
- **证据**：`.agents/skills/antfu-ecosystem/antfu/SKILL.md`

✅ **正例**：
```ts
// 使用 shallow ref 避免大对象的深度响应式开销
const largeData = shallowRef(data)
```

---

## 5. 测试规范（Vitest）

### 5.1 测试文件命名

- **规则（MUST）**：测试文件与源文件同目录，命名为 `foo.test.ts`。
- **证据**：`.agents/skills/antfu-ecosystem/antfu/SKILL.md`

```
src/composables/
  useTenantTable.ts
  useTenantTable.test.ts
```

### 5.2 使用 describe/it API

- **规则（MUST）**：使用 `describe`/`it` API（不使用 `test`）。
- **证据**：`.agents/skills/antfu-ecosystem/antfu/SKILL.md`

✅ **正例**：
```ts
describe('useTenantTable', () => {
  it('should fetch tenants on mount', async () => {
    // ...
  })
})
```

### 5.3 快照测试

- **规则（SHOULD）**：对复杂输出使用 `toMatchSnapshot`。
- **规则（SHOULD）**：对语言特定快照使用 `toMatchFileSnapshot` 并显式指定路径。
- **证据**：`.agents/skills/antfu-ecosystem/antfu/SKILL.md`

---

## 6. 工具链选择（Tooling Choices）

### 6.1 包管理器：pnpm

- **规则（MUST）**：使用 pnpm 作为包管理器。
- **证据**：`src/web/package.json` 的 `preinstall` 脚本强制 `only-allow pnpm`。
- **验证**：`pnpm -C src/web install`

### 6.2 @antfu/ni 命令

- **规则（SHOULD）**：使用 `@antfu/ni` 简化包管理命令。
- **证据**：`.agents/skills/antfu-ecosystem/antfu/SKILL.md`

| 命令 | 描述 |
|------|------|
| `ni` | 安装依赖 |
| `ni <pkg>` / `ni -D <pkg>` | 添加依赖 / 开发依赖 |
| `nr <script>` | 运行脚本 |
| `nu` | 升级依赖 |
| `nun <pkg>` | 卸载依赖 |
| `nci` | 清洁安装（`pnpm i --frozen-lockfile`） |
| `nlx <pkg>` | 执行包（`npx`） |

### 6.3 ESLint 配置

- **规则（MUST）**：使用 `@antfu/eslint-config`。
- **证据**：`.agents/skills/antfu-ecosystem/antfu/SKILL.md`

```js
// eslint.config.mjs
import antfu from '@antfu/eslint-config'

export default antfu()
```

**完成任务后运行**：
```bash
pnpm run lint --fix
```

**详细配置**：参见 `.claude/skills/antfu/references/antfu-eslint-config.md`

### 6.4 Git Hooks

- **规则（MUST）**：使用 `simple-git-hooks` + `lint-staged`。
- **证据**：`.agents/skills/antfu-ecosystem/antfu/SKILL.md`

```json
{
  "simple-git-hooks": {
    "pre-commit": "pnpm i --frozen-lockfile --ignore-scripts --offline && npx lint-staged"
  },
  "lint-staged": { "*": "eslint --fix" },
  "scripts": {
    "prepare": "npx simple-git-hooks"
  }
}
```

**本项目实现**：`src/web/lefthook.yml`（pre-commit 自动 prettier/eslint/stylelint fix）

### 6.5 pnpm Catalogs

- **规则（SHOULD）**：在 `pnpm-workspace.yaml` 中使用命名 catalog 进行版本管理。
- **证据**：`.agents/skills/antfu-ecosystem/antfu/SKILL.md`

| Catalog | 用途 |
|---------|------|
| `prod` | 生产依赖 |
| `inlined` | 打包器内联依赖 |
| `dev` | 开发工具（linter、bundler、testing） |
| `frontend` | 前端库 |

**注意**：避免使用默认 catalog，catalog 名称可根据项目需求调整。

---

## 7. Vue 3 最佳实践（Vue Best Practices）

### 7.1 Composition API 优先

- **规则（MUST）**：始终使用 Composition API + `<script setup>` + TypeScript。
- **证据**：`.agents/skills/vuejs-ai/vue-best-practices/SKILL.md`
- **例外**：除非项目明确要求 Options API。

✅ **正例**：
```vue
<script setup lang="ts">
import { ref } from 'vue'

const count = ref(0)
</script>
```

### 7.2 响应式规范

#### 7.2.1 优先使用 ref() 而非 reactive()

- **规则（SHOULD）**：优先使用 `ref()` 而非 `reactive()`。
- **证据**：`.agents/skills/vuejs-ai/vue-best-practices/reference/prefer-ref-over-reactive.md`
- **原因**：`ref()` 更灵活，避免解构丢失响应式。

✅ **正例**：
```ts
const count = ref(0)
const user = ref({ name: 'John' })
```

❌ **反例**：
```ts
const state = reactive({ count: 0 })
const { count } = state // 丢失响应式
```

#### 7.2.2 访问 ref 值

- **规则（MUST）**：在脚本中访问 ref 值需要 `.value`，模板中自动解包。
- **证据**：`.agents/skills/vuejs-ai/vue-best-practices/reference/ref-value-access.md`

```ts
const count = ref(0)
console.log(count.value) // 脚本中需要 .value
```

```vue
<template>
  <div>{{ count }}</div> <!-- 模板中自动解包 -->
</template>
```

#### 7.2.3 大对象使用 shallowRef

- **规则（SHOULD）**：对大对象或外部库数据使用 `shallowRef` 避免深度响应式开销。
- **证据**：`.agents/skills/vuejs-ai/vue-best-practices/reference/shallow-ref-for-performance.md`

```ts
import { shallowRef } from 'vue'

const largeData = shallowRef(hugeObject)
```

### 7.3 Computed 规范

#### 7.3.1 Computed 无副作用

- **规则（MUST）**：Computed getter 不应有副作用（API 调用、状态修改）。
- **证据**：`.agents/skills/vuejs-ai/vue-best-practices/reference/computed-no-side-effects.md`

❌ **反例**：
```ts
const data = computed(() => {
  fetch('/api/data') // 副作用！
  return someValue
})
```

#### 7.3.2 Computed 返回值只读

- **规则（MUST）**：不要修改 computed 返回值。
- **证据**：`.agents/skills/vuejs-ai/vue-best-practices/reference/computed-return-value-readonly.md`

❌ **反例**：
```ts
const sortedList = computed(() => list.value.sort())
sortedList.value.push(item) // 错误！
```

✅ **正例**：
```ts
const sortedList = computed(() => [...list.value].sort())
```

### 7.4 组件规范

#### 7.4.1 Props 只读

- **规则（MUST）**：Props 是只读的，不要在子组件中修改。
- **证据**：`.agents/skills/vuejs-ai/vue-best-practices/reference/props-are-read-only.md`

❌ **反例**：
```ts
const props = defineProps<{ count: number }>()
props.count++ // 错误！
```

✅ **正例**：
```ts
const props = defineProps<{ count: number }>()
const emit = defineEmits<{ update: [count: number] }>()

function increment() {
  emit('update', props.count + 1)
}
```

#### 7.4.2 组件命名 PascalCase

- **规则（MUST）**：组件使用 PascalCase 命名以区分原生元素。
- **证据**：`.agents/skills/vuejs-ai/vue-best-practices/reference/component-naming-pascalcase.md`

✅ **正例**：
```vue
<template>
  <TenantTable />
</template>
```

#### 7.4.3 优先 Props/Emit 而非组件 Refs

- **规则（SHOULD）**：优先使用 props/emit 而非通过 ref 访问子组件。
- **证据**：`.agents/skills/vuejs-ai/vue-best-practices/reference/prefer-props-emit-over-component-refs.md`
- **原因**：减少耦合。

### 7.5 模板规范

#### 7.5.1 避免 v-if 与 v-for 同时使用

- **规则（MUST）**：不要在同一元素上同时使用 `v-if` 和 `v-for`。
- **证据**：`.agents/skills/vuejs-ai/vue-best-practices/reference/no-v-if-with-v-for.md`

❌ **反例**：
```vue
<div v-for="item in items" v-if="item.visible">
  {{ item.name }}
</div>
```

✅ **正例**：
```vue
<div v-for="item in visibleItems" :key="item.id">
  {{ item.name }}
</div>

<script setup>
const visibleItems = computed(() => items.value.filter(i => i.visible))
</script>
```

#### 7.5.2 v-for 使用 computed 过滤

- **规则（SHOULD）**：对过滤或排序的列表使用 computed。
- **证据**：`.agents/skills/vuejs-ai/vue-best-practices/reference/v-for-use-computed-for-filtering.md`

#### 7.5.3 v-html XSS 安全

- **规则（MUST）**：渲染不受信任的用户内容为 HTML 时必须消毒。
- **证据**：`.agents/skills/vuejs-ai/vue-best-practices/reference/v-html-xss-security.md`

❌ **反例**：
```vue
<div v-html="userInput"></div> <!-- XSS 风险！ -->
```

✅ **正例**：
```ts
import DOMPurify from 'dompurify'

const sanitizedHtml = computed(() => DOMPurify.sanitize(userInput.value))
```

```vue
<div v-html="sanitizedHtml"></div>
```

### 7.6 Composables 规范

#### 7.6.1 命名与返回模式

- **规则（MUST）**：Composable 命名以 `use` 开头，返回对象包含响应式状态。
- **证据**：`.agents/skills/vuejs-ai/vue-best-practices/reference/composable-naming-return-pattern.md`

✅ **正例**：
```ts
export function useTenantTable() {
  const data = ref([])
  const loading = ref(false)

  return { data, loading }
}
```

#### 7.6.2 避免隐藏副作用

- **规则（MUST）**：Composable 不应有影响外部状态的隐藏副作用。
- **证据**：`.agents/skills/vuejs-ai/vue-best-practices/reference/composable-avoid-hidden-side-effects.md`

#### 7.6.3 只读状态

- **规则（SHOULD）**：防止不受控的 composable 状态修改，使用 `readonly()`。
- **证据**：`.agents/skills/vuejs-ai/vue-best-practices/reference/composable-readonly-state.md`

```ts
export function useCounter() {
  const count = ref(0)

  function increment() {
    count.value++
  }

  return {
    count: readonly(count), // 只读
    increment,
  }
}
```

---

## 8. Vite 配置规范

### 8.1 使用 TypeScript 配置

- **规则（MUST）**：优先使用 `vite.config.ts`。
- **证据**：`.agents/skills/antfu-ecosystem/vite/SKILL.md`

### 8.2 始终使用 ESM

- **规则（MUST）**：始终使用 ESM，避免 CommonJS。
- **证据**：`.agents/skills/antfu-ecosystem/vite/SKILL.md`

### 8.3 常用配置

```ts
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [],
  resolve: { alias: { '@': '/src' } },
  server: { port: 3000, proxy: { '/api': 'http://localhost:8080' } },
  build: { target: 'esnext', outDir: 'dist' },
})
```

---

## 9. 执行命令（Verification Commands）

### 9.1 代码检查

```bash
pnpm -C src/web check
```

包含：
- `check:circular` - 循环依赖检查
- `check:dep` - 依赖检查
- `check:type` - 类型检查
- `check:cspell` - 拼写检查

### 9.2 代码格式化

```bash
pnpm -C src/web format
# 或
pnpm run lint --fix
```

### 9.3 单元测试

```bash
pnpm -C src/web test:unit
```

### 9.4 E2E 测试

```bash
pnpm -C src/web test:gate
```

---

## 10. 关联文档（Related Documents）

| 文档 | 路径 | 说明 |
|------|------|------|
| Frontend Standards | `docs2/handbook/standards/frontend-standards.md` | 前端标准（真相源） |
| Frontend Rules | `docs2/handbook/standards/frontend-standards.md` | 前端可执行规范（原 `docs/00-PROJECT-HANDBOOK/frontend-rules.md` 已并入，旧路径仅作历史入口） |
| Testing Standards | `docs2/handbook/standards/testing-standards.md` | 测试标准 |
| Vue Best Practices Skill | `.agents/skills/vuejs-ai/vue-best-practices/SKILL.md` | Vue 3 最佳实践技能 |
| Antfu Skill | `.agents/skills/antfu-ecosystem/antfu/SKILL.md` | Anthony Fu 偏好技能 |
| Vite Skill | `.agents/skills/antfu-ecosystem/vite/SKILL.md` | Vite 构建工具技能 |

---

## 11. 技能索引（Skills Index）

完整技能索引：`.agents/skills/CATALOG.md`

常用技能：
- `antfu` - Anthony Fu 工具链与约定
- `vue-best-practices` - Vue 3 最佳实践（**必须加载**）
- `vite` - Vite 构建工具
- `vitest` - Vitest 测试框架
- `pinia` - Pinia 状态管理
- `vueuse-functions` - VueUse 组合式工具

---

## 12. 版本信息（Version Info）

- **文档版本**：1.0.0
- **更新日期**：2026-03-09
- **基于技能版本**：
  - `antfu`: 2026.02.03
  - `vue-best-practices`: 17.0.0
  - `vite`: 2026.1.31

---

## 附录 A：快速检查清单（Quick Checklist）

提交代码前检查：

- [ ] 文件职责单一，大文件已拆分
- [ ] 类型已分离到 `types.ts`
- [ ] 使用 `ref()` 而非 `reactive()`
- [ ] Computed 无副作用
- [ ] Props 未被修改
- [ ] 组件使用 PascalCase 命名
- [ ] 避免 `v-if` 与 `v-for` 同时使用
- [ ] 运行 `pnpm run lint --fix`
- [ ] 运行 `pnpm -C src/web check`
- [ ] 运行 `pnpm -C src/web test:unit`
- [ ] Git hooks 已配置（lefthook.yml）

---

## 附录 B：常见问题（FAQ）

### Q1: 何时使用 `ref()` vs `reactive()`？

**A**: 优先使用 `ref()`。`reactive()` 解构会丢失响应式，且不能替换整个对象。

### Q2: 如何避免 computed 副作用？

**A**: Computed getter 应纯函数，不做 API 调用或状态修改。副作用放在 `watch` 或 `watchEffect` 中。

### Q3: Props 如何双向绑定？

**A**: 使用 `defineModel()` 或 `emit('update:propName')`。

### Q4: 何时使用 `shallowRef`？

**A**: 大对象、外部库实例、不需要深度响应式的数据。

### Q5: 如何处理 XSS 风险？

**A**: 使用 `DOMPurify` 消毒用户输入，避免直接 `v-html` 渲染不受信任内容。

---

**END OF DOCUMENT**
