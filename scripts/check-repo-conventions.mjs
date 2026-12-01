import { readdirSync, existsSync, readFileSync, globSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative, sep } from 'node:path'
import { execFileSync } from 'node:child_process'
import { checkTokens } from './design-tokens.mjs'
import { checkDesktopFile, checkTestManifest } from './test-policy.mjs'

const read = p => readFileSync(p, 'utf8')
const manifest = dir => JSON.parse(read(join(dir,'package.json')))
const dirs = ['apps','packages'].flatMap(parent => readdirSync(parent).map(name => join(parent,name))).filter(d => existsSync(join(d,'package.json')))
const members = new Set(JSON.parse(execFileSync('pnpm',['list','-r','--depth','-1','--json'])).map(p=>p.path))
const packages = new Map(dirs.map(d=>[manifest(d).name,d]))
const forbidden = { contracts: new Set(['*']) }
const isForbiddenDep = (from, to) => forbidden[from]?.has('*') || forbidden[from]?.has(to)
const catalogDeps = new Set([
  'effect', 'typescript', '@types/node', 'oxlint', 'knip', 'vitest', '@effect/vitest', 'zod',
  '@orpc/contract', '@orpc/server', '@orpc/openapi', '@orpc/openapi-client', '@orpc/client', '@orpc/tanstack-query',
])
const contractsRuntimeDeps = new Set(['zod', '@orpc/contract'])
const effectRuntimeImportRe = /(?:^|[^\w$])(?:(?:import|export)\s+(?!type\b)(?:\*\s+as\s+\w+|\{[^}]*\}|\w+(?:\s*,\s*\{[^}]*\})?)\s+from\s+|import\s+|(?:import|require)\s*\(\s*)['"]effect\/(?:Schema|Context)(?:\/[^'"]*)?['"]/
const hasForbiddenEffectRuntimeImport = source => {
  if (!/['"]effect\/(?:Schema|Context)/.test(source)) return false
  return effectRuntimeImportRe.test(source.replace(/^\s*(?:\/\/|\/\*|\*).*$/gm, ''))
}
const testFileRe = /\.test\.ts$/
const testkitFileRe = /\.testkit\.ts$/
const importTrivia = String.raw`(?:\s|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*)*`
const testkitImportRe = new RegExp([
  String.raw`(?<![\w$.])(?:(?:import|export)\s+[^'";\x60]+?\bfrom|import(?:${importTrivia}\()?|require${importTrivia}\()${importTrivia}(['"\x60])[^'"\x60\r\n]+\.testkit(?:\.ts)?\1`,
  String.raw`\/\*[\s\S]*?\*\/|\/\/[^\r\n]*`,
  String.raw`"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\x60(?:\\[\s\S]|[^\x60\\])*\x60`,
].join('|'), 'g')
const testOrganizationGuide = 'test-organization-and-testkits'
function fail(dir, code, fix, guide) {
  console.error(dir, code, fix, '— pnpm guidance retrieve', guide)
  process.exitCode = 1
}
// Use the desktop compiler so TSX, comments and strings follow the same grammar as the app.
const ts = createRequire(new URL('../apps/desktop/package.json', import.meta.url))('typescript')
let guards
try {
  guards = checkTokens().guards
} catch (error) {
  console.error(error.message, '— pnpm guidance retrieve desktop-design-tokens-and-stories')
  process.exit(1)
}

const palettes = guards.forbiddenTailwindPalettes.join('|')
const paletteClass = new RegExp(`^(?:bg|text|border|ring|fill|stroke|outline|divide|from|via|to)-(?:${palettes})-\\d+$`)
const literalColor = /#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{4}|[\da-f]{3})(?![\w-])|\b(?:rgba?|hsla?)\(/i
// Bind local class/style constants (including CVA variants) without loading the dependency graph.
const desktopTsx = ts.createProgram(globSync('apps/desktop/src/**/*.tsx'), { noResolve: true, noLib: true, types: [], jsx: ts.JsxEmit.Preserve })
const checker = desktopTsx.getTypeChecker()

function checkStyleExpression(node, kind, tree, seen) {
  if (!node || seen.has(node)) return
  seen.add(node)
  if (ts.isIdentifier(node)) {
    const symbol = ts.isShorthandPropertyAssignment(node.parent)
      ? checker.getShorthandAssignmentValueSymbol(node.parent) : checker.getSymbolAtLocation(node)
    const decl = symbol?.valueDeclaration
    if (decl && decl.getSourceFile() === tree && ts.isVariableDeclaration(decl)) {
      checkStyleExpression(decl.initializer, kind, tree, seen)
    }
    return
  }
  if (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) {
    const location = tree.fileName + ':' + (tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1)
    if (kind === 'style') {
      const hit = literalColor.exec(node.text)
      if (hit) fail(location, 'C15', `内联样式使用字面色值 ${hit[0]}；改用语义 Token`, 'desktop-design-tokens-and-stories')
      return
    }
    for (const token of node.text.split(/\s+/)) {
      // Ignore variants (including ID selectors); keep colons inside arbitrary values.
      const utility = token.split(/:(?![^[\]]*\])/).at(-1).replace(/^!|!$/g, '')
      const base = utility.split('/')[0]
      if (paletteClass.test(base) || (utility.includes('[') && literalColor.test(utility))) {
        fail(location, 'C15', `${token} 使用默认色板或字面色值；改用语义 Token`, 'desktop-design-tokens-and-stories')
      }
      if (guards.forbiddenUtilities.some(rule => rule.endsWith('-') ? base.startsWith(rule) : base === rule)) {
        fail(location, 'C16', `${token} 属于视觉禁区；移除渐变或使用语义阴影`, 'desktop-design-tokens-and-stories')
      }
    }
    return
  }
  if (ts.isConditionalExpression(node)) {
    checkStyleExpression(node.whenTrue, kind, tree, seen)
    checkStyleExpression(node.whenFalse, kind, tree, seen)
  } else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) {
    checkStyleExpression(node.right, kind, tree, seen)
  } else {
    ts.forEachChild(node, child => checkStyleExpression(child, kind, tree, seen))
  }
}
function checkImports(p, root, dir, inTests) {
  const [layer, feature] = relative(root, p).split(sep)
  const desktopTree = desktopTsx.getSourceFile(p)
  const tree = desktopTree ?? ts.createSourceFile(p, read(p), ts.ScriptTarget.Latest)
  const seen = { className: new Set(), style: new Set() }
  function visit(node, parentRing = false) {
    if (desktopTree && ts.isCallExpression(node) && ts.isIdentifier(node.expression) && ['cn', 'cva'].includes(node.expression.text)) {
      for (const arg of node.arguments) checkStyleExpression(arg, 'className', tree, seen.className)
    }
    if (desktopTree && ts.isJsxAttribute(node) && ts.isIdentifier(node.name)) {
      const kind = node.name.text
      if (kind === 'className' || kind === 'style') checkStyleExpression(node.initializer, kind, tree, seen[kind])
    }
    if (dir === 'apps/desktop' && p.endsWith('.tsx') && (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node))) {
      const tag = node.openingElement ?? node
      const name = tag.tagName
      const imported = checker.getSymbolAtLocation(name)?.declarations?.find(ts.isImportSpecifier)
      if (name.getText(tree).split('.').at(-1) === 'Dialog' || imported?.propertyName?.text === 'Dialog') {
        for (const prop of tag.attributes.properties) {
          const keys = ts.isJsxSpreadAttribute(prop)
            ? checker.getTypeAtLocation(prop.expression).getProperties().map(key => key.name)
            : [prop.name.getText(tree)]
          if (keys.includes('className') || keys.includes('style')) {
            const line = tree.getLineAndCharacterOfPosition(prop.getStart(tree)).line + 1
            fail(p+':'+line, 'C17', 'Dialog 尺寸使用 size="sm|md|lg"，不接受 className 或 style', 'desktop-design-tokens-and-stories')
          }
        }
      }
      const attr = tag.attributes.properties.find(a => a.name?.getText(tree) === 'className')
      const classes = attr?.initializer?.getText(tree) ?? ''
      if (classes.includes('focus-visible:outline-none') && !(parentRing && classes.includes('after:inset-0')) && !/focus-visible:ring(?:-[1248])?(?=[\s"'`])/.test(classes)) {
        const line = tree.getLineAndCharacterOfPosition(tag.getStart(tree)).line + 1
        fail(p+':'+line, 'C14', '恢复控件焦点环', 'desktop-accessibility')
      }
      // A stretched control may delegate its outline to the enclosing card.
      if (classes.includes('has-[:focus-visible]:outline ')) parentRing = true
    }
    if (dir === 'packages/contracts' && !inTests && p.endsWith('.ts') &&
        ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) &&
        ['transform', 'default', 'readonly', 'optional'].includes(node.expression.name.text)) {
      fail(p, 'C12', `禁止 .${node.expression.name.text}()；可选键改用 .exactOptional()，移除线协议变换、默认值或运行期冻结`, 'protocol-contract-boundaries')
    }
    const spec = ts.isImportDeclaration(node) || ts.isExportDeclaration(node) ? node.moduleSpecifier
      : ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword ? node.arguments[0] : undefined
    const boundarySpec = spec ?? (
      ts.isExternalModuleReference(node) ? node.expression
        : ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) ? node.argument.literal
        : ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'require' ? node.arguments[0]
        : undefined
    )
    if (boundarySpec && ts.isStringLiteralLike(boundarySpec)) {
      const id = boundarySpec.text
      if (dir === 'apps/desktop' && p !== join(root, 'components/ui/dialog.tsx') && /^@base-ui\/react\/dialog(?:\/|$)/.test(id)) {
        fail(p, 'C17', '改从 components/ui/dialog 导入 Dialog 并使用 size 预设', 'desktop-design-tokens-and-stories')
      }
      if (id === 'effect' || id.startsWith('effect/') || (dir === 'packages/contracts' && id.startsWith('node:'))) {
        fail(p, 'C7', `${dir} 源码禁止导入 ${id}`, 'package-dag-and-ssot')
      }
    }
    if (dir === 'apps/desktop' && /\.tsx?$/.test(p) && spec && ts.isStringLiteralLike(spec)) {
      const id = spec.text
      const path = id.startsWith('@/') ? join(root, id.slice(2))
        : /^\.{1,2}(?:\/|$)/.test(id) ? join(dirname(p), id) : undefined
      if (path) {
        const [target, sub] = relative(root, path).split(sep)
        const workbench = target === 'components' && sub === 'workbench'
        const forbidden = (layer === 'api' && ['features', 'components', 'stores'].includes(target))
          || (layer === 'features' && (workbench || (target === 'features' && sub !== feature)))
          || (layer === 'components' && feature === 'ui' && (workbench || ['features', 'api', 'stores'].includes(target)))
        if (forbidden) fail(p, 'C11', `移除逆向依赖 ${id}；业务组合放在 components/workbench，由上层传入数据与回调`, 'package-dag-and-ssot')
      }
    }
    ts.forEachChild(node, child => visit(child, parentRing))
  }
  visit(tree)
}
for (const dir of dirs) {
  const pkg = manifest(dir)
  const name = dir.split('/')[1]
  if (!members.has(join(process.cwd(),dir))) fail(dir,'C1','把包加入 pnpm-workspace.yaml','workspace-catalog-deps')
  if (dir.startsWith('packages/')) {
    const allowedExports = { '.': './src/index.ts' }
    if (pkg.exports?.['.'] !== allowedExports['.'] || Object.entries(pkg.exports ?? {}).some(([key, target]) => !Object.hasOwn(allowedExports, key) || allowedExports[key] !== target)) {
      fail(dir,'C2','从 src/index.ts 导出根入口，只使用已登记的子路径','monorepo-package-exports')
    }
  }
  const guardImports = dir === 'apps/desktop' || dir === 'packages/contracts'
  for (const field of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
    for (const [dep, version] of Object.entries(pkg[field] ?? {})) {
      if (catalogDeps.has(dep) && version !== 'catalog:') fail(dir, 'C3', dep+' 改用 catalog:', 'workspace-catalog-deps')
      if (dir.startsWith('packages/') && dep === '@types/node') fail(dir, 'C7', '共享包禁止依赖 @types/node，改用标准 TS 类型', 'package-dag-and-ssot')
      if (dir === 'packages/contracts' && field !== 'devDependencies' && !contractsRuntimeDeps.has(dep)) {
        fail(dir, 'C7', `contracts 运行时依赖仅允许 zod 与 @orpc/contract；移除 ${dep}`, 'package-dag-and-ssot')
      } else if (guardImports && dep === 'effect') {
        fail(dir, 'C7', `${dir} 禁止依赖 effect`, 'package-dag-and-ssot')
      }
      if (packages.has(dep) && (!packages.get(dep).startsWith('packages/') || (dir.startsWith('packages/') && isForbiddenDep(name, packages.get(dep).split('/')[1])))) fail(dir,'C5','移除逆向依赖 '+dep,'package-dag-and-ssot')
    }
  }
  const srcRoot = join(dir, 'src')
  const checkSharedNames = dir === 'packages/contracts' || dir === 'packages/provider-core'
  function checkSrc(path, inTests = false) {
    const entries = readdirSync(path, { withFileTypes: true })
    const files = entries.filter(entry => entry.isFile())
    if (dir !== 'apps/desktop' && !inTests && (files.some(file => testkitFileRe.test(file.name)) ||
        files.filter(file => testFileRe.test(file.name)).length > 2)) {
      fail(path, 'C10', '将测试与夹具移入 __tests__/', testOrganizationGuide)
    }
    for (const file of files) {
      const p = join(path, file.name)
      if (guardImports && /\.[cm]?[jt]sx?$/.test(file.name)) checkImports(p, srcRoot, dir, inTests)
      if (checkSharedNames && path === srcRoot && file.name !== 'index.ts') {
        fail(p, 'C8', `${name}/src 根目录除 index.ts 外不得平铺文件，请放入领域子目录`, 'monorepo-package-exports')
      }
      if (checkSharedNames && file.name.endsWith('.ts')) {
        const validName = inTests
          ? /^[a-z0-9]+(?:-[a-z0-9]+)*(?:(?:\.[a-z0-9]+(?:-[a-z0-9]+)*)?\.test|\.testkit)?\.ts$/
          : /^[a-z0-9]+(?:-[a-z0-9]+)*\.ts$/
        if (!validName.test(file.name)) {
          fail(p, 'C8', `${name}/src 文件名须使用 kebab-case`, 'monorepo-package-exports')
        }
      }
      if (dir === 'packages/provider-core' && file.name.endsWith('.ts') && hasForbiddenEffectRuntimeImport(read(p))) {
        fail(p, 'C7', 'provider-core 源码禁止运行时导入 effect/Schema 或 effect/Context', 'package-dag-and-ssot')
      }
      if (inTests || testFileRe.test(file.name) || testkitFileRe.test(file.name) || !/\.[cm]?[jt]sx?$/.test(file.name)) continue
      const source = read(p)
      if (dir === 'apps/desktop' && p.endsWith('.tsx') && !p.endsWith('.stories.tsx')) {
        const lines = source.replace(/\r?\n$/, '').split(/\r?\n/).length
        if (lines > 400) fail(p, 'C18', `${lines} 行超过 400 行；按职责拆分组件`, 'desktop-design-tokens-and-stories')
      }
      if (dir === 'apps/desktop' && file.name.endsWith('.tsx') && source.includes('[&_svg]:size-auto')) {
        fail(p, 'C13', '禁止 [&_svg]:size-auto（会覆盖子级 size-* 使 SVG 退回 24px）；改用原生语义按钮或在子 SVG 上显式指定尺寸', 'desktop-ui-primitives-and-overrides')
      }
      if (dir !== 'apps/desktop' && source.includes('.testkit') && source.matchAll(testkitImportRe).some(match => match[1])) {
        fail(p, 'C10', '生产源码不得导入 testkit；只在测试或夹具中使用', testOrganizationGuide)
      }
    }
    for (const entry of entries) {
      if (entry.isDirectory()) checkSrc(join(path, entry.name), inTests || entry.name === '__tests__')
    }
  }
  if (checkSharedNames || existsSync(srcRoot)) checkSrc(srcRoot)
  function outside(path) {
    for (const e of readdirSync(path,{withFileTypes:true})) {
      const p=join(path,e.name)
      if (e.isDirectory()&&!['node_modules','dist'].includes(e.name)&&p!==join(dir,'src')) outside(p)
      if (e.isFile()&&/\.tsx?$/.test(p)&&!['apps/desktop/vite.config.ts','apps/desktop/.storybook/main.ts','apps/desktop/.storybook/preview.tsx','apps/server/drizzle.config.ts'].includes(p)&&p!==join(dir,'vitest.config.ts')) fail(p,'C4','将源码移入 src/','monorepo-package-exports')
    }
  }
  outside(dir)
  const configs=dir==='apps/desktop'?['tsconfig.app.json','tsconfig.node.json']:['tsconfig.json']
  if (!pkg.scripts?.typecheck||configs.some(f=>!existsSync(join(dir,f))||JSON.parse(read(join(dir,f))).extends!=='../../tsconfig.base.json')) fail(dir,'C6','补齐 typecheck 和根 TS 基线继承','typescript-erasable-esm')
  for (const message of checkTestManifest(dir, pkg, existsSync(join(dir, 'vitest.config.ts')))) {
    fail(join(dir, 'package.json'), 'C9', message, 'deterministic-tests')
  }
  if (dir === 'apps/desktop') {
    const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z', '--', dir], { encoding: 'utf8' })
    for (const path of files.split('\0').filter(p => p && existsSync(p))) {
      const source = /\.[cm]?[jt]sx?$/.test(path) ? read(path) : ''
      for (const { rule, message } of checkDesktopFile(path, source)) {
        fail(path, rule, message, rule === 'C9' ? 'deterministic-tests' : testOrganizationGuide)
      }
    }
  }
}

// Composite gamma-encoded sRGB before converting each channel to linear light.
function luminance(rgb) {
  return rgb.map(c => c / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0)
}
const tokenFile = 'apps/desktop/src/styles/tokens.css'
const css = read(tokenFile).replace(/\/\*[\s\S]*?\*\//g, '')
for (const theme of ['dark', 'light']) {
  const block = css.split(`:root[data-theme="${theme}"]`)[1]?.split('}')[0] ?? ''
  const tokens = Object.fromEntries([...block.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(m => m.slice(1)))
  const rgb = name => /^#[\da-f]{6}$/i.test(tokens[name]) ? tokens[name].slice(1).match(/../g).map(c => parseInt(c, 16)) : null
  for (const bg of ['bg-canvas','bg-surface','bg-subtle']) {
    for (const fg of ['text-primary','text-secondary','text-muted','accent-sage','accent-amber','accent-danger','accent-stale','accent-blue']) {
      const front = rgb(fg), back = rgb(bg)
      function check(base, description) {
        const a = front && luminance(front), b = base && luminance(base)
        const ratio = a != null && b != null ? (Math.max(a,b)+0.05)/(Math.min(a,b)+0.05) : null
        if (ratio == null || ratio < 4.5) fail(tokenFile,'C14',`${theme}: ${fg} / ${description}: ${ratio ?? 'N/A (missing or invalid token)'}`, 'desktop-accessibility')
      }
      check(back,bg)
      if (fg.startsWith('accent-')) {
        const soft = tokens[fg+'-soft']?.match(/^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([\d.]+)\s*\)$/)?.slice(1).map(Number)
        const valid = soft && soft.slice(0,3).every(c => c <= 255) && soft[3] >= 0 && soft[3] <= 1
        check(valid && back ? back.map((c,i) => soft[i]*soft[3]+c*(1-soft[3])) : null, fg+'-soft on '+bg)
      }
    }
  }
}

// C19: docs/rfcs frontmatter, README registration, handed-off evidence, and active PLAN RFC gate.
const rfcStatuses = new Set(['draft', 'accepted', 'implementing', 'handed-off', 'superseded', 'rejected'])
const forbiddenPlanRfcStatuses = new Set(['draft', 'rejected'])
function failDoc(path, code, fix) {
  console.error(path, code, fix, '— 见 docs/rfcs/README.md')
  process.exitCode = 1
}
function parseFrontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?=\r?$)/m.exec(text)
  if (match?.index !== 0) return null
  return Object.fromEntries(Array.from(match[1].matchAll(/^(\w+):\s*(.+)$/gm), ([, k, v]) => [k, v.trim()]))
}
if (existsSync('docs/rfcs')) {
  const rfcIndexText = existsSync('docs/rfcs/README.md') ? read('docs/rfcs/README.md') : ''
  const rfcStatusByPath = new Map()
  for (const rfcPath of globSync('docs/rfcs/*.md').sort()) {
    const fileName = rfcPath.slice('docs/rfcs/'.length)
    if (fileName === 'README.md') continue
    if (!/^\d{4}-\d{2}-\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/.test(fileName)) {
      failDoc(rfcPath, 'C19', 'RFC 文件名须符合 YYYY-MM-DD-<kebab-slug>.md')
    }
    const content = read(rfcPath)
    const meta = parseFrontmatter(content)
    if (!meta) {
      failDoc(rfcPath, 'C19', '缺少顶部平铺 YAML frontmatter（至少包含 type、status、issue）')
      continue
    }
    if (meta.type !== 'rfc') failDoc(rfcPath, 'C19', 'RFC frontmatter 须声明 type: rfc')
    if (!rfcStatuses.has(meta.status)) {
      failDoc(rfcPath, 'C19', `RFC status 非法（${meta.status ?? '缺失'}），须为 ${[...rfcStatuses].join(' / ')}`)
    } else {
      rfcStatusByPath.set(rfcPath, meta.status)
    }
    if (!/^[1-9]\d*$/.test(meta.issue ?? '')) failDoc(rfcPath, 'C19', 'RFC frontmatter 须包含正整数主关联 issue')
    if (!rfcIndexText.includes(`(${fileName})`)) {
      failDoc(rfcPath, 'C19', `尚未在 docs/rfcs/README.md 中登记 (${fileName})`)
    }
    if (meta.status === 'handed-off') {
      const hasAdrs = /^\[[^\]]+\]$/.test(meta.adrs ?? '') && meta.adrs.slice(1, -1).trim().length > 0
      const hasHandoffLink = /移交去向[^\r\n]*\]\([^)]+\)/.test(content)
      if (!hasAdrs && !hasHandoffLink) {
        failDoc(rfcPath, 'C19', 'status 为 handed-off 时须至少填写 adrs 或在正文“移交去向”中链接正式文档')
      }
    }
  }
  for (const planPath of globSync('docs/dev-plan/active/*/PLAN.md').sort()) {
    const content = read(planPath)
    const meta = parseFrontmatter(content)
    const referenced = new Set()
    const frontmatterRfc = meta?.rfc?.replace(/^(['"])(.*)\1$/, '$2')
    if (frontmatterRfc && frontmatterRfc !== 'none') referenced.add(frontmatterRfc)
    for (const [, name] of content.matchAll(/(?:\.\.\/)+rfcs\/([^)\s#]+\.md)/g)) {
      if (name !== 'README.md') referenced.add(`docs/rfcs/${name}`)
    }
    for (const refPath of referenced) {
      if (!existsSync(refPath)) {
        failDoc(planPath, 'C19', `引用的 RFC 不存在：${refPath}`)
        continue
      }
      const status = rfcStatusByPath.get(refPath)
      if (status && forbiddenPlanRfcStatuses.has(status)) {
        failDoc(planPath, 'C19', `活动 PLAN 不得引用未接受提案 ${refPath}（status: ${status}）`)
      }
    }
  }
}
