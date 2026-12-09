import { readFileSync, writeFileSync } from 'node:fs'

const design = 'ui-design/DESIGN.md'
const css = 'apps/desktop/src/styles/tokens.css'

type TokenMap = Record<string, string>
type Spec = { version: 1; themes: Record<'dark' | 'light', TokenMap>; themeInline: TokenMap; guards: { forbiddenUtilities: string[]; forbiddenTailwindPalettes: string[] } }

function requireToken(valid: unknown, message: string): asserts valid {
  if (!valid) throw new Error(`${design}: ${message}`)
}

function expectKeys(map: unknown, keys: string[], name: string) {
  requireToken(map && typeof map === 'object' && !Array.isArray(map) &&
    Object.keys(map).length === keys.length && keys.every(k => Object.hasOwn(map, k)), `${name} 需要字段：${keys.join(', ')}`)
}

const cssKey = /^--[a-z][a-z0-9-]*$/
const alias = /^var\((--[a-z][a-z0-9-]*)\)$/
const pixels = /^(?:0|[1-9]\d*)(?:\.\d+)?px$/
const fontStack = /^(?:"[\w -]+"|[a-zA-Z][\w-]*)(?:, (?:"[\w -]+"|[a-zA-Z][\w-]*))*$/
const channel = String.raw`(?:25[0-5]|2[0-4]\d|1\d\d|\d{1,2})`
const rgba = String.raw`rgba\( *(?:${channel} *, *){3}(?:0(?:\.\d+)?|1(?:\.0+)?) *\)`
const hex = String.raw`#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})`
const color = new RegExp(`^(?:${hex}|transparent|${rgba})$`, 'i')
const layer = String.raw`(?:0|-?\d+px) (?:0|-?\d+px) (?:0|\d+px) ${rgba}`
const shadow = new RegExp(`^${layer}(?:, ${layer})*$`)
const optionalShadow = new RegExp(`^(?:none|${layer}(?:, ${layer})*)$`)
const duration = /^(?:0|[1-9]\d*)(?:\.\d+)?m?s$/
const easing = /^cubic-bezier\((?:0(?:\.\d+)?|1(?:\.0+)?), *-?\d+(?:\.\d+)?, *(?:0(?:\.\d+)?|1(?:\.0+)?), *-?\d+(?:\.\d+)?\)$/

function valueFormat(key: string, group: string, themeName?: string) {
  if (key === '--popover-shadow' || (group === 'themeInline' && key === '--shadow-popover')) return shadow
  if (key === '--composer-shadow') return group === 'dark' ? optionalShadow : shadow
  if (group === 'themeInline' && key === '--shadow-composer') return themeName === 'dark' ? optionalShadow : shadow
  if (group === 'themeInline' && key.startsWith('--motion-')) return duration
  if (group === 'themeInline' && key.startsWith('--ease-')) return easing
  if (key.startsWith('--font-')) return fontStack
  if (key.endsWith('--font-weight')) return /^[1-9]00$/
  if (key.startsWith('--radius-') || (group === 'themeInline' && key.startsWith('--text-'))) return pixels
  return color
}

function validateMap(map: unknown, name: string, theme: TokenMap = {}, themeName?: string): asserts map is TokenMap {
  requireToken(map && typeof map === 'object' && !Array.isArray(map) && Object.keys(map).length, `${name} 必须是非空映射`)
  const variables: TokenMap = { ...theme, ...map }
  for (const [key, value] of Object.entries(map)) {
    requireToken(cssKey.test(key) && typeof value === 'string' && value.trim() === value && value.length > 0, `${name}.${key} 需要 CSS 变量名及非空字符串`)
    requireToken(!Object.hasOwn(theme, key), `${name}.${key} 覆盖了主题变量`)
    const path = new Set([key])
    let literal = value
    for (let ref; (ref = alias.exec(literal)?.[1]);) {
      requireToken(Object.hasOwn(variables, ref), `${name}.${key} 引用未定义变量 ${ref}`)
      requireToken(!path.has(ref), `${name}: 循环别名 ${[...path, ref].join(' → ')}`)
      path.add(ref)
      literal = variables[ref]!
    }
    requireToken(valueFormat(key, name, themeName).test(literal), `${name}.${key} 的 CSS 值无效：${literal}`)
  }
}

export function parseDesignTokens(markdown: string) {
  const lines = markdown.trimEnd().split(/\r?\n/)
  const starts = lines.flatMap((line, i) => line.trim() === '```yaml design-tokens' ? [i] : [])
  requireToken(starts.length === 1 && lines.at(-1) === '```', '文件底部必须有唯一的 yaml design-tokens 块')
  const spec = Object.create(null)
  const parents = [spec]
  for (let i = starts[0]! + 1; i < lines.length - 1; i++) {
    if (lines[i] === '') continue
    const match = /^( *)([a-zA-Z][a-zA-Z0-9]*|--[a-z][a-z0-9-]*):(?: (.+))?$/.exec(lines[i]!)
    const depth = match ? match[1]!.length / 2 : NaN
    requireToken(match && Number.isInteger(depth) && depth < parents.length, `第 ${i + 1} 行键名或缩进无效`)
    const key = match[2]!, raw = match[3]
    const parent = parents[depth]
    requireToken(!Object.hasOwn(parent, key), `第 ${i + 1} 行重复字段 ${key}`)
    parents.length = depth + 1
    if (raw === undefined) {
      parent[key] = Object.create(null)
      parents.push(parent[key])
    } else {
      try {
        parent[key] = JSON.parse(raw)
      } catch {
        throw new Error(`${design}:${i + 1}: 值须为双引号字符串、字符串数组或版本号`)
      }
      requireToken(typeof parent[key] !== 'object' || Array.isArray(parent[key]), `第 ${i + 1} 行应使用缩进映射或字符串数组`)
    }
  }
  expectKeys(spec, ['version', 'themes', 'themeInline', 'guards'], '契约')
  requireToken(spec.version === 1, 'version 必须是 1')
  expectKeys(spec.themes, ['dark', 'light'], 'themes')
  for (const [name, theme] of Object.entries(spec.themes)) {
    validateMap(theme, name)
    validateMap(spec.themeInline, 'themeInline', theme, name)
  }
  for (const key of [
    '--font-sans',
    '--font-mono',
    '--radius-sm',
    '--radius-md',
    '--radius-lg',
    '--radius-composer',
    '--shadow-popover',
    '--shadow-composer',
    '--motion-instant',
    '--motion-fast',
    '--motion-normal',
    '--ease-out',
    '--ease-in-out',
  ]) {
    requireToken(Object.hasOwn(spec.themeInline, key), `themeInline 缺少 ${key}`)
  }
  expectKeys(spec.themes.light, Object.keys(spec.themes.dark), 'themes.light')
  expectKeys(spec.guards, ['forbiddenTailwindPalettes', 'forbiddenUtilities'], 'guards')
  for (const [key, values] of Object.entries(spec.guards)) {
    requireToken(Array.isArray(values) && values.length && new Set(values).size === values.length &&
      values.every(v => typeof v === 'string' && /^[a-z][a-z0-9-]*$/.test(v)), `guards.${key} 需要非空且不重复的名称列表`)
  }
  return spec as Spec
}

export function renderTokensCss({ themes, themeInline }: Pick<Spec, 'themes' | 'themeInline'>) {
  const declarations = (map: TokenMap) => Object.entries(map).map(([k, v]) => `  ${k}: ${v};`).join('\n')
  const blocks = (['dark', 'light'] as const).map(name =>
    `${name === 'dark' ? ':root,\n' : ''}:root[data-theme="${name}"] {\n  color-scheme: ${name};\n${declarations(themes[name])}\n}`)
  return `/* GENERATED FROM ui-design/DESIGN.md — DO NOT EDIT. Run: pnpm tokens:sync */\n${blocks.join('\n\n')}\n\n@theme inline {\n${declarations(themeInline)}\n}\n`
}

function loadSpec() {
  return parseDesignTokens(readFileSync(design, 'utf8'))
}

export function syncTokens() {
  writeFileSync(css, renderTokensCss(loadSpec()))
}

export function checkTokens() {
  const spec = loadSpec()
  if (readFileSync(css, 'utf8') !== renderTokensCss(spec)) throw new Error(`${css} 与 ${design} 不一致；运行 pnpm tokens:sync`)
  return spec as Spec
}

if (import.meta.main) {
  try {
    if (process.argv[2] === '--sync') syncTokens()
    else if (process.argv[2] === '--check') checkTokens()
    else throw new Error('用法：node scripts/design-tokens.mts --sync | --check')
  } catch (error) {
    console.error((error as Error).message)
    process.exitCode = 1
  }
}
