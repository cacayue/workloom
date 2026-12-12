import { report, fileDiagnostics } from '../lib/report.mts'
import { importSpecifier, syntax, forbiddenServerEdge, ts, sourceFile, lazyChecker } from '../lib/ast.mts'
import { read, fail, checkIsolationRules } from './shared.mts'
import { desktopRules } from './desktop-ui.mts'
import { workspaceConfig, readJson } from '../lib/repo.mts'
import type * as TS from 'typescript'
import { entries, exists as existsSync, gitFiles, glob, digest } from '../lib/inputs.mts'
import { posix } from 'node:path'
import { checkDesktopFile, checkTestManifest } from '../test-policy.mts'

const { dirname, join, relative } = posix
const testkitFileRe = /\.testkit\.ts$/
const testFileRe = /\.test\.ts$/
function makeImportCheck(getChecker:()=>TS.TypeChecker,styleContext:string) {
  const checkStyleExpression = desktopRules(getChecker)
  return function checkImports(p: string, source:string, root: string, dir: string, inTests: boolean) {
    const [layer, feature] = relative(root, p).split('/')
    const desktopTree = dir === 'apps/desktop' && p.endsWith('.tsx')
    fileDiagnostics('imports',p,digest(source)+(desktopTree ? styleContext : ''),() => {
      const tree = sourceFile(p, source)
      const seen = { className: new Set<TS.Node>(), style: new Set<TS.Node>() }
      const ring = new WeakSet<TS.Node>()
      for (const node of syntax(tree).nodes) {
        let parentRing = ring.has(node.parent)
        if (desktopTree && ts.isCallExpression(node) && ts.isIdentifier(node.expression) && ['cn', 'cva'].includes(node.expression.text)) {
          for (const arg of node.arguments) checkStyleExpression(arg, 'className', tree, seen.className)
        }
        if (desktopTree && ts.isJsxAttribute(node) && ts.isIdentifier(node.name)) {
          const kind = node.name.text
          if (kind === 'className' || kind === 'style') checkStyleExpression(node.initializer, kind, tree, seen[kind])
        }
        if (desktopTree && (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node))) {
          const tag = ts.isJsxElement(node) ? node.openingElement : node
          const name = tag.tagName
          const checker = getChecker()
          const imported = checker.getSymbolAtLocation(name)?.declarations?.find(ts.isImportSpecifier)
          if (name.getText(tree).split('.').at(-1) === 'Dialog' || imported?.propertyName?.text === 'Dialog') {
            for (const prop of tag.attributes.properties) {
              const keys = ts.isJsxSpreadAttribute(prop)
                ? checker.getTypeAtLocation(prop.expression).getProperties().map(key => key.name)
                : [prop.name.getText(tree)]
              if (keys.includes('className') || keys.includes('style')) {
                const line = tree.getLineAndCharacterOfPosition(prop.getStart(tree)).line + 1
                fail(p+':'+line, 'C17', 'Dialog 尺寸使用 原语定义的语义化 size，不接受 className 或 style')
              }
            }
          }
          const attr = tag.attributes.properties.find((a): a is TS.JsxAttribute => ts.isJsxAttribute(a) && a.name.getText(tree) === 'className')
          const classes = attr?.initializer?.getText(tree) ?? ''
          if (classes.includes('focus-visible:outline-none') && !(parentRing && classes.includes('after:inset-0')) && !/focus-visible:ring(?:-[1248])?(?=[\s"'`])/.test(classes)) {
            const line = tree.getLineAndCharacterOfPosition(tag.getStart(tree)).line + 1
            fail(p+':'+line, 'C14', '恢复控件焦点环')
          }
          // A stretched control may delegate its outline to the enclosing card.
          if (classes.includes('has-[:focus-visible]:outline ')) parentRing = true
        }
        if (dir === 'packages/contracts' && !inTests && p.endsWith('.ts') &&
            ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) &&
            (['transform', 'preprocess', 'default', 'readonly', 'optional'].includes(node.expression.name.text) ||
              (ts.isPropertyAccessExpression(node.expression.expression) && node.expression.expression.name.text === 'coerce'))) {
          fail(p, 'C12', `禁止 .${node.expression.name.text}()；可选键改用 .exactOptional()，保留原始 wire 类型；转换与默认值只在 transport 解码`)
        }
        const spec = importSpecifier(node)
        if (spec) {
          const id = spec.text
          if (dir === 'packages/provider-core' && /^effect\/(Schema|Context)(\/|$)/.test(id) &&
              !(ts.isImportTypeNode(node) || ts.isImportDeclaration(node) && node.importClause?.isTypeOnly || ts.isExportDeclaration(node) && node.isTypeOnly))
            fail(p, 'C7', 'provider-core 源码禁止运行时导入 '+id)
          if (dir !== 'apps/desktop' && !inTests && !testFileRe.test(p) && !testkitFileRe.test(p) && /\.testkit(?:\.ts)?$/.test(id))
            fail(p, 'C10', '生产源码不得导入 testkit；只在测试或夹具中使用')
          if (dir === 'apps/server' && !inTests && id.startsWith('.')) {
            const [target] = relative(root, join(dirname(p), id)).split('/')
            if (forbiddenServerEdge(layer, target)) {
              fail(p, 'C25', `禁止 ${layer} -> ${target}：${id}；通过共享端口在入口装配`)
            }
          }
          if (dir === 'apps/desktop' && p !== join(root, 'components/ui/dialog.tsx') && /^@base-ui\/react\/dialog(?:\/|$)/.test(id)) {
            fail(p, 'C17', '改从 components/ui/dialog 导入 Dialog 并使用 size 预设')
          }
          if ((dir !== 'apps/server' && dir !== 'packages/provider-core' && (id === 'effect' || id.startsWith('effect/'))) || (dir === 'packages/contracts' && id.startsWith('node:'))) {
            fail(p, 'C7', `${dir} 源码禁止导入 ${id}`)
          }
        }
        if (dir === 'apps/desktop' && /\.tsx?$/.test(p) && spec) {
          const id = spec.text
          const path = id.startsWith('@/') ? join(root, id.slice(2))
            : /^\.{1,2}(?:\/|$)/.test(id) ? join(dirname(p), id) : undefined
          if (path) {
            const [target = '', sub] = relative(root, path).split('/')
            const workbench = target === 'components' && sub === 'workbench'
            const forbidden = (layer === 'api' && ['features', 'components', 'stores'].includes(target))
              || (layer === 'stores' && target === 'features')
              || (layer === 'features' && (workbench || (target === 'features' && sub !== feature)))
              || (layer === 'components' && feature === 'ui' && (workbench || ['features', 'api', 'stores'].includes(target)))
            if (forbidden) fail(p, 'C11', `移除逆向依赖 ${id}；业务组合放在 components/workbench，由上层传入数据与回调`)
          }
        }
        if (parentRing) ring.add(node)
      }
    })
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
        fail(at, 'C23', '移除 @ts-ignore；确需 @ts-expect-error 时说明原因')
      }
      if (/^oxlint-disable(?:-next-line|-line)?\b/.test(line) &&
          !/^oxlint-disable(?:-next-line|-line)?\s+[\w@/-]+(?:\s*,\s*[\w@/-]+)*\s+--\s+\S/.test(line)) {
        fail(at, 'C24', '限定 oxlint 规则并在 -- 后说明原因')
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

export function checkPackages() {
  const tsx = glob('apps/desktop/src/**/*.ts{,x}').filter(path => path.endsWith('.tsx'))
  const tsxPaths = new Set(tsx)
  const getChecker = lazyChecker(tsx, path => tsxPaths.has(path) ? sourceFile(path,read(path)) : undefined)
  const styleContext = digest(JSON.stringify([read('ui-design/DESIGN.md'), ...tsx.map(path => [path,digest(read(path))])]))
  const checkImports = makeImportCheck(getChecker,styleContext)
  const manifest = (dir: string) => readJson(join(dir,'package.json'))
  const dirs = ['apps','packages'].flatMap(parent => entries(parent).map(e => join(parent,e.name))).filter(d => existsSync(join(d,'package.json')))
  const {members, catalog:catalogDeps} = workspaceConfig(dirs)
  const manifests = new Map(['.',...dirs].map(dir => [dir,manifest(dir)]))
  const packages = new Map(dirs.map(dir => [manifests.get(dir).name,dir]))
  const contractsRuntimeDeps = new Set(['zod', '@orpc/contract'])
  const testOrganizationGuide = 'test-organization-and-testkits'
  const ownedFiles = gitFiles('apps', 'packages', 'scripts', ':(top,glob)vitest.config.*').split('\0')
  const dependencyFields = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']
  for (const dir of ['.', ...dirs]) {
    const pkg = manifests.get(dir)
    for (const field of dependencyFields) {
      for (const [dep, version] of Object.entries(pkg[field] ?? {})) {
        if (catalogDeps.has(dep) && version !== 'catalog:') fail(dir, 'C3', dep+' 改用 catalog:')
      }
    }
  }

  for (const dir of dirs) {
    const pkg = manifests.get(dir)
    const name = dir.split('/')[1]!
    if (!members.has(dir)) fail(dir,'C1','把包加入 pnpm-workspace.yaml')
    if (dir.startsWith('packages/')) {
      if (pkg.exports?.['.'] !== './src/index.ts' || Object.keys(pkg.exports).length !== 1) {
        fail(dir,'C2','从 src/index.ts 导出根入口，只使用已登记的子路径')
      }
    }
    const guardImports = dir === 'apps/server' || dir === 'apps/desktop' || dir === 'packages/contracts'
    for (const field of dependencyFields) {
      for (const dep of Object.keys(pkg[field] ?? {})) {
        if (dir.startsWith('packages/') && dep === '@types/node') fail(dir, 'C7', '共享包禁止依赖 @types/node，改用标准 TS 类型')
        if (dir === 'packages/contracts' && field !== 'devDependencies' && !contractsRuntimeDeps.has(dep)) {
          fail(dir, 'C7', `contracts 运行时依赖仅允许 zod 与 @orpc/contract；移除 ${dep}`)
        } else if (guardImports && dir !== 'apps/server' && dep === 'effect') {
          fail(dir, 'C7', `${dir} 禁止依赖 effect`)
        }
        if (packages.has(dep) && (!packages.get(dep)!.startsWith('packages/') || (dir.startsWith('packages/') && name === 'contracts'))) fail(dir,'C5','移除逆向依赖 '+dep)
      }
    }
    const srcRoot = join(dir, 'src')
    const checkSharedNames = dir === 'packages/contracts' || dir === 'packages/provider-core'
    function checkSrc(path: string, inTests = false) {
      const children = entries(path)
      const files = children.filter(entry => entry.isFile())
      if (dir !== 'apps/desktop' && !inTests && (files.some(file => testkitFileRe.test(file.name)) ||
          files.filter(file => testFileRe.test(file.name)).length > 2)) {
        fail(path, 'C10', '将测试与夹具移入 __tests__/')
      }
      for (const file of files) {
        const p = join(path, file.name)
        const code = /\.[cm]?[jt]sx?$/.test(file.name) ? read(p) : undefined
        if (code !== undefined) checkImports(p, code, srcRoot, dir, inTests)
        if (checkSharedNames && path === srcRoot && file.name !== 'index.ts') {
          fail(p, 'C8', `${name}/src 根目录除 index.ts 外不得平铺文件，请放入领域子目录`)
        }
        if (checkSharedNames && file.name.endsWith('.ts')) {
          const validName = inTests
            ? /^[a-z0-9]+(?:-[a-z0-9]+)*(?:(?:\.[a-z0-9]+(?:-[a-z0-9]+)*)?\.test|\.testkit)?\.ts$/
            : /^[a-z0-9]+(?:-[a-z0-9]+)*\.ts$/
          if (!validName.test(file.name)) {
            fail(p, 'C8', `${name}/src 文件名须使用 kebab-case`)
          }
        }
        if (inTests || testFileRe.test(file.name) || testkitFileRe.test(file.name) || code === undefined) continue
        const source = code
        if (dir === 'apps/desktop' && p.endsWith('.tsx') && !p.endsWith('.stories.tsx')) {
          const lines = source.replace(/\r?\n$/, '').split(/\r?\n/).length
          if (lines > 400) report('warn', p, 'C18', `${lines} 行超过 400 行；按职责拆分组件`, 'desktop-design-tokens-and-stories')
        }
        if (dir === 'apps/desktop' && file.name.endsWith('.tsx') && source.includes('[&_svg]:size-auto')) {
          fail(p, 'C13', '禁止 [&_svg]:size-auto（会覆盖子级 size-* 使 SVG 退回 24px）；改用原生语义按钮或在子 SVG 上显式指定尺寸')
        }

      }
      for (const entry of children) {
        if (entry.isDirectory()) checkSrc(join(path, entry.name), inTests || entry.name === '__tests__')
      }
    }
    if (checkSharedNames || existsSync(srcRoot)) checkSrc(srcRoot)
    function outside(path: string) {
      for (const e of entries(path)) {
        const p=join(path,e.name)
        if (e.isDirectory()&&!['node_modules','dist'].includes(e.name)&&p!==join(dir,'src')) outside(p)
        if (e.isFile()&&/\.tsx?$/.test(p)&&!['apps/desktop/vite.config.ts','apps/desktop/.storybook/main.ts','apps/desktop/.storybook/preview.tsx','apps/server/drizzle.config.ts'].includes(p)&&p!==join(dir,'vitest.config.ts')) fail(p,'C4','将源码移入 src/')
      }
    }
    outside(dir)
    const configs=dir==='apps/desktop'?['tsconfig.app.json','tsconfig.node.json']:['tsconfig.json']
    if (!pkg.scripts?.typecheck||configs.some(f=>!existsSync(join(dir,f))||JSON.parse(read(join(dir,f))).extends!=='../../tsconfig.base.json')) fail(dir,'C6','补齐 typecheck 和根 TS 基线继承')
    for (const message of checkTestManifest(dir, pkg, existsSync(join(dir, 'vitest.config.ts')))) {
      fail(join(dir, 'package.json'), 'C9', message)
    }
    if (dir === 'apps/desktop') {
      for (const path of ownedFiles.filter(p => p.startsWith(dir + '/') && existsSync(p))) {
        const source = /\.[cm]?[jt]sx?$/.test(path) ? read(path) : ''
        if (path.endsWith('.css') && path !== 'apps/desktop/src/styles/workbench.css' && /@(?:-webkit-)?keyframes\b/i.test(read(path).replace(/\/\*[\s\S]*?\*\//g, ''))) {
          fail(path, 'C19', '禁止在 styles/workbench.css 之外定义 @keyframes')
        }
        fileDiagnostics('desktop',path,digest(source)+(tsxPaths.has(path) ? styleContext : ''),() => {
        for (const { rule, message } of checkDesktopFile(path, source, tsxPaths.has(path) ? getChecker : undefined)) {
          fail(path, rule, message, rule === 'C9' ? 'deterministic-tests' : testOrganizationGuide)
        }
        })
      }
    }
  }

  for (const file of ownedFiles) {
    if (!/\.[cm]?[jt]sx?$/.test(file) || !existsSync(file)) continue
    const tree = sourceFile(file, read(file))
    if (/@ts-(ignore|expect-error)|oxlint-disable/.test(tree.text)) checkDirectives(tree)
    checkIsolationRules(tree)
    const owner = dirs.find(dir => file.startsWith(dir + '/'))
    for (const {spec} of syntax(tree).references) {
      if (/^\.{1,2}(?:\/|$)/.test(spec.text)) {
        const target = join(dirname(file), spec.text)
        if (file.startsWith('apps/server/src/providers/') && file.split('/').includes('__tests__') &&
            /^apps\/server\/src\/runtime(?:\/|$)/.test(target))
          fail(file, 'C25', 'Provider 不得反向导入 runtime：' + spec.text)
        const targetOwner = dirs.find(dir => target === dir || target.startsWith(dir + '/'))
        if (targetOwner && targetOwner !== owner) {
          const line = tree.getLineAndCharacterOfPosition(spec.getStart(tree)).line + 1
          fail(file + ':' + line, 'C22', '跨包导入须使用包入口：' + spec.text)
        }
      }
    }
  }
}
