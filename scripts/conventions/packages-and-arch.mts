import { read, fail } from './shared.mts'
import { ts, desktopTsx, checker, checkStyleExpression } from './desktop-ui.mts'
import { pnpmCommand } from '../pnpm-command.mts'
import type * as TS from 'typescript'
import { readdirSync, existsSync } from 'node:fs'
import { posix, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { checkDesktopFile, checkTestManifest } from '../test-policy.mts'

const { dirname, join, relative } = posix
const manifest = (dir: string) => JSON.parse(read(join(dir,'package.json')))
const dirs = ['apps','packages'].flatMap(parent => readdirSync(parent).map(name => join(parent,name))).filter(d => existsSync(join(d,'package.json')))
const members = new Set(JSON.parse(execFileSync(...pnpmCommand(['list','-r','--depth','-1','--json']), {encoding: 'utf8'})).map((p: {path: string})=>resolve(p.path)))
const packages = new Map(dirs.map(d=>[manifest(d).name,d]))
const forbidden: Record<string, Set<string>> = { contracts: new Set(['*']) }
const isForbiddenDep = (from: string, to: string) => forbidden[from]?.has('*') || forbidden[from]?.has(to)
const catalogDeps = new Set(Object.keys(JSON.parse(execFileSync(...pnpmCommand(['config', 'get', 'catalog', '--json']), { encoding: 'utf8' }))))
const contractsRuntimeDeps = new Set(['zod', '@orpc/contract'])
const effectRuntimeImportRe = /(?:^|[^\w$])(?:(?:import|export)\s+(?!type\b)(?:\*\s+as\s+\w+|\{[^}]*\}|\w+(?:\s*,\s*\{[^}]*\})?)\s+from\s+|import\s+|(?:import|require)\s*\(\s*)['"]effect\/(?:Schema|Context)(?:\/[^'"]*)?['"]/
const hasForbiddenEffectRuntimeImport = (source: string) => {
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
function importSpecifier(node: TS.Node) {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return node.moduleSpecifier
  if (ts.isExternalModuleReference(node)) return node.expression
  if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) return node.argument.literal
  if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
      ts.isIdentifier(node.expression) && node.expression.text === 'require')) return node.arguments[0]
}

function checkImports(p: string, root: string, dir: string, inTests: boolean) {
  const [layer, feature] = relative(root, p).split('/')
  const desktopTree = desktopTsx.getSourceFile(p)
  const tree = desktopTree ?? ts.createSourceFile(p, read(p), ts.ScriptTarget.Latest)
  const seen = { className: new Set<TS.Node>(), style: new Set<TS.Node>() }
  function visit(node: TS.Node, parentRing = false) {
    if (desktopTree && ts.isCallExpression(node) && ts.isIdentifier(node.expression) && ['cn', 'cva'].includes(node.expression.text)) {
      for (const arg of node.arguments) checkStyleExpression(arg, 'className', tree, seen.className)
    }
    if (desktopTree && ts.isJsxAttribute(node) && ts.isIdentifier(node.name)) {
      const kind = node.name.text
      if (kind === 'className' || kind === 'style') checkStyleExpression(node.initializer, kind, tree, seen[kind])
    }
    if (dir === 'apps/desktop' && p.endsWith('.tsx') && (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node))) {
      const tag = ts.isJsxElement(node) ? node.openingElement : node
      const name = tag.tagName
      const imported = checker.getSymbolAtLocation(name)?.declarations?.find(ts.isImportSpecifier)
      if (name.getText(tree).split('.').at(-1) === 'Dialog' || imported?.propertyName?.text === 'Dialog') {
        for (const prop of tag.attributes.properties) {
          const keys = ts.isJsxSpreadAttribute(prop)
            ? checker.getTypeAtLocation(prop.expression).getProperties().map(key => key.name)
            : [prop.name.getText(tree)]
          if (keys.includes('className') || keys.includes('style')) {
            const line = tree.getLineAndCharacterOfPosition(prop.getStart(tree)).line + 1
            fail(p+':'+line, 'C17', 'Dialog 尺寸使用 原语定义的语义化 size，不接受 className 或 style', 'desktop-design-tokens-and-stories')
          }
        }
      }
      const attr = tag.attributes.properties.find((a): a is TS.JsxAttribute => ts.isJsxAttribute(a) && a.name.getText(tree) === 'className')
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
        (['transform', 'preprocess', 'default', 'readonly', 'optional'].includes(node.expression.name.text) ||
          (ts.isPropertyAccessExpression(node.expression.expression) && node.expression.expression.name.text === 'coerce'))) {
      fail(p, 'C12', `禁止 .${node.expression.name.text}()；可选键改用 .exactOptional()，保留原始 wire 类型；转换与默认值只在 transport 解码`, 'protocol-contract-boundaries')
    }
    const spec = importSpecifier(node)
    if (spec && ts.isStringLiteralLike(spec)) {
      const id = spec.text
      if (dir === 'apps/server' && !inTests && id.startsWith('.')) {
        const [target] = relative(root, join(dirname(p), id)).split('/')
        if ((layer === 'persistence' && target === 'runtime') ||
            ((layer === 'runtime' || layer === 'transport') && target === 'persistence')) {
          fail(p, 'C25', `禁止 ${layer} -> ${target}：${id}；通过共享端口在入口装配`, 'package-dag-and-ssot')
        }
      }
      if (dir === 'apps/desktop' && p !== join(root, 'components/ui/dialog.tsx') && /^@base-ui\/react\/dialog(?:\/|$)/.test(id)) {
        fail(p, 'C17', '改从 components/ui/dialog 导入 Dialog 并使用 size 预设', 'desktop-design-tokens-and-stories')
      }
      if ((dir !== 'apps/server' && (id === 'effect' || id.startsWith('effect/'))) || (dir === 'packages/contracts' && id.startsWith('node:'))) {
        fail(p, 'C7', `${dir} 源码禁止导入 ${id}`, 'package-dag-and-ssot')
      }
    }
    if (dir === 'apps/desktop' && /\.tsx?$/.test(p) && spec && ts.isStringLiteralLike(spec)) {
      const id = spec.text
      const path = id.startsWith('@/') ? join(root, id.slice(2))
        : /^\.{1,2}(?:\/|$)/.test(id) ? join(dirname(p), id) : undefined
      if (path) {
        const [target = '', sub] = relative(root, path).split('/')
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
const dependencyFields = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']
for (const dir of ['.', ...dirs]) {
  const pkg = manifest(dir)
  for (const field of dependencyFields) {
    for (const [dep, version] of Object.entries(pkg[field] ?? {})) {
      if (catalogDeps.has(dep) && version !== 'catalog:') fail(dir, 'C3', dep+' 改用 catalog:', 'workspace-catalog-deps')
    }
  }
}

for (const dir of dirs) {
  const pkg = manifest(dir)
  const name = dir.split('/')[1]!
  if (!members.has(resolve(dir))) fail(dir,'C1','把包加入 pnpm-workspace.yaml','workspace-catalog-deps')
  if (dir.startsWith('packages/')) {
    const allowedExports: Record<string, string> = { '.': './src/index.ts' }
    if (pkg.exports?.['.'] !== allowedExports['.'] || Object.entries(pkg.exports ?? {}).some(([key, target]) => !Object.hasOwn(allowedExports, key) || allowedExports[key] !== target)) {
      fail(dir,'C2','从 src/index.ts 导出根入口，只使用已登记的子路径','monorepo-package-exports')
    }
  }
  const guardImports = dir === 'apps/server' || dir === 'apps/desktop' || dir === 'packages/contracts'
  for (const field of dependencyFields) {
    for (const dep of Object.keys(pkg[field] ?? {})) {
      if (dir.startsWith('packages/') && dep === '@types/node') fail(dir, 'C7', '共享包禁止依赖 @types/node，改用标准 TS 类型', 'package-dag-and-ssot')
      if (dir === 'packages/contracts' && field !== 'devDependencies' && !contractsRuntimeDeps.has(dep)) {
        fail(dir, 'C7', `contracts 运行时依赖仅允许 zod 与 @orpc/contract；移除 ${dep}`, 'package-dag-and-ssot')
      } else if (guardImports && dir !== 'apps/server' && dep === 'effect') {
        fail(dir, 'C7', `${dir} 禁止依赖 effect`, 'package-dag-and-ssot')
      }
      if (packages.has(dep) && (!packages.get(dep)!.startsWith('packages/') || (dir.startsWith('packages/') && isForbiddenDep(name, packages.get(dep)!.split('/')[1]!)))) fail(dir,'C5','移除逆向依赖 '+dep,'package-dag-and-ssot')
    }
  }
  const srcRoot = join(dir, 'src')
  const checkSharedNames = dir === 'packages/contracts' || dir === 'packages/provider-core'
  function checkSrc(path: string, inTests = false) {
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
        if (lines > 400) console.warn(p, 'C18', `${lines} 行超过 400 行；按职责拆分组件`, 'desktop-design-tokens-and-stories')
      }
      if (dir === 'apps/desktop' && file.name.endsWith('.tsx') && source.includes('[&_svg]:size-auto')) {
        fail(p, 'C13', '禁止 [&_svg]:size-auto（会覆盖子级 size-* 使 SVG 退回 24px）；改用原生语义按钮或在子 SVG 上显式指定尺寸', 'desktop-ui-primitives-and-overrides')
      }
      if (dir !== 'apps/desktop' && source.includes('.testkit') && [...source.matchAll(testkitImportRe)].some(match => match[1])) {
        fail(p, 'C10', '生产源码不得导入 testkit；只在测试或夹具中使用', testOrganizationGuide)
      }
    }
    for (const entry of entries) {
      if (entry.isDirectory()) checkSrc(join(path, entry.name), inTests || entry.name === '__tests__')
    }
  }
  if (checkSharedNames || existsSync(srcRoot)) checkSrc(srcRoot)
  function outside(path: string) {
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
      if (path.endsWith('.css') && path !== 'apps/desktop/src/styles/workbench.css' && /@(?:-webkit-)?keyframes\b/i.test(read(path).replace(/\/\*[\s\S]*?\*\//g, ''))) {
        fail(path, 'C19', '禁止在 styles/workbench.css 之外定义 @keyframes', 'desktop-design-tokens-and-stories')
      }
      for (const { rule, message } of checkDesktopFile(path, source)) {
        fail(path, rule, message, rule === 'C9' ? 'deterministic-tests' : testOrganizationGuide)
      }
    }
  }
}

function checkDirectives(tree: TS.SourceFile) {
  const seen = new Set<number>()
  function comment(start: number, end: number) {
    if (seen.has(start)) return
    seen.add(start)
    const lines = tree.text.slice(start, end).replace(/^\/\/\/?|^\/\*|\*\/$/g, '').split(/\r?\n/)
    for (const [index, raw] of lines.entries()) {
      const line = raw.trim().replace(/^\*\s*/, '')
      const at = tree.fileName + ':' + (tree.getLineAndCharacterOfPosition(start).line + index + 1)
      if (/^@ts-ignore\b/.test(line) || /^@ts-expect-error\b/.test(line) && !/^@ts-expect-error\b[\s:-]*[^\s:-]/.test(line)) {
        fail(at, 'C23', '移除 @ts-ignore；确需 @ts-expect-error 时说明原因', 'typescript-erasable-esm')
      }
      if (/^oxlint-disable(?:-next-line|-line)?\b/.test(line) &&
          !/^oxlint-disable(?:-next-line|-line)?\s+[\w@/-]+(?:\s*,\s*[\w@/-]+)*\s+--\s+\S/.test(line)) {
        fail(at, 'C24', '限定 oxlint 规则并在 -- 后说明原因', 'typescript-erasable-esm')
      }
    }
  }
  function tokens(node: TS.Node) {
    if (node.kind >= ts.SyntaxKind.FirstToken && node.kind <= ts.SyntaxKind.LastToken) {
      ts.forEachLeadingCommentRange(tree.text, node.pos, comment)
      ts.forEachTrailingCommentRange(tree.text, node.end, comment)
    } else {
      for (const child of node.getChildren(tree)) tokens(child)
    }
  }
  tokens(tree)
}

const ownedFiles = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z', '--', 'apps', 'packages', 'scripts', ':(top,glob)vitest.config.*'], { encoding: 'utf8' })
for (const file of ownedFiles.split('\0')) {
  if (!/\.[cm]?[jt]sx?$/.test(file) || !existsSync(file)) continue
  const tree = desktopTsx.getSourceFile(file) ?? ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest)
  if (/@ts-(ignore|expect-error)|oxlint-disable/.test(tree.text)) checkDirectives(tree)
  const owner = dirs.find(dir => file.startsWith(dir + '/'))
  function visitImport(node: TS.Node) {
    const spec = importSpecifier(node)
    if (spec && ts.isStringLiteralLike(spec) && /^\.{1,2}(?:\/|$)/.test(spec.text)) {
      const target = join(dirname(file), spec.text)
      if (file.startsWith('apps/server/src/providers/') && (target === 'apps/server/src/runtime' || target.startsWith('apps/server/src/runtime/'))) {
        const line = tree.getLineAndCharacterOfPosition(spec.getStart(tree)).line + 1
        fail(file + ':' + line, 'C25', 'Provider 不得反向导入 runtime：' + spec.text, 'package-dag-and-ssot')
      }
      const targetOwner = dirs.find(dir => target === dir || target.startsWith(dir + '/'))
      if (targetOwner && targetOwner !== owner) {
        const line = tree.getLineAndCharacterOfPosition(spec.getStart(tree)).line + 1
        fail(file + ':' + line, 'C22', '跨包导入须使用包入口：' + spec.text, 'package-dag-and-ssot')
      }
    }
    ts.forEachChild(node, visitImport)
  }
  visitImport(tree)
}
