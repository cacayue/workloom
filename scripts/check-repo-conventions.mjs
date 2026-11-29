import { readdirSync, existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative, sep } from 'node:path'
import { execFileSync } from 'node:child_process'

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
function checkImports(p, root, dir, inTests) {
  const [layer, feature] = relative(root, p).split(sep)
  const tree = ts.createSourceFile(p, read(p), ts.ScriptTarget.Latest)
  function visit(node) {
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
    ts.forEachChild(node, visit)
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
    if (!inTests && (files.some(file => testkitFileRe.test(file.name)) ||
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
      if (dir === 'apps/desktop' && file.name.endsWith('.tsx') && source.includes('[&_svg]:size-auto')) {
        fail(p, 'C13', '禁止 [&_svg]:size-auto（会覆盖子级 size-* 使 SVG 退回 24px）；改用原生语义按钮或在子 SVG 上显式指定尺寸', 'desktop-ui-primitives-and-overrides')
      }
      if (source.includes('.testkit') && source.matchAll(testkitImportRe).some(match => match[1])) {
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
      if (e.isFile()&&/\.tsx?$/.test(p)&&!['apps/desktop/vite.config.ts','apps/server/drizzle.config.ts'].includes(p)&&p!==join(dir,'vitest.config.ts')) fail(p,'C4','将源码移入 src/','monorepo-package-exports')
    }
  }
  outside(dir)
  const configs=dir==='apps/desktop'?['tsconfig.app.json','tsconfig.node.json']:['tsconfig.json']
  if (!pkg.scripts?.typecheck||configs.some(f=>!existsSync(join(dir,f))||JSON.parse(read(join(dir,f))).extends!=='../../tsconfig.base.json')) fail(dir,'C6','补齐 typecheck 和根 TS 基线继承','typescript-erasable-esm')
  const testConfig=dir==='apps/desktop'?'vite.config.ts':'vitest.config.ts'
  if (!/\bvitest\b/.test(pkg.scripts?.test??'')||!pkg.devDependencies?.vitest||!existsSync(join(dir,testConfig))) fail(dir,'C9','统一使用 Vitest：声明 vitest 依赖、测试脚本与配置','deterministic-tests')
}
