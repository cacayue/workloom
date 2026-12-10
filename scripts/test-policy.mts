import { importSpecifier } from './lib/import-specifier.mts'
import type * as TS from 'typescript'
import { createRequire } from 'node:module'
import { basename } from 'node:path'

const desktop = 'apps/desktop'
const requireDesktop = createRequire(new URL('../apps/desktop/package.json', import.meta.url))
const addon = /^@storybook\/(?:addon-vitest|test-runner)(?:\/|$)/
const framework = /^(?:vitest|@vitest\/[^/]+|@effect\/vitest|@playwright\/test|playwright(?:-core)?|@testing-library\/[^/]+|jest|@jest\/[^/]+|mocha|chai|cypress|node:test)(?:\/|$)/
const forbiddenModule = (id: string) => framework.test(id) || addon.test(id)
const storyAssertions = new Set(['expect', 'fn', 'spyOn', 'mocked'])
const testkit = /(?:^|[/.\-_])testkits?(?=[/.\-_]|$)/i
const runnerConfig = /^(?:(?:vitest|playwright|jest|cypress)\.(?:config|workspace|projects)\.|\.mocharc\.)/

type Manifest = Partial<Record<'scripts' | 'dependencies' | 'devDependencies' | 'peerDependencies' | 'optionalDependencies', Record<string, string>>> & { storybook?: { addons?: (string | { name: string })[] }; [key: string]: unknown }
export const hasVitestTest = (pkg: Manifest) => invokesRunner(pkg.scripts?.test ?? '', true)

function invokesRunner(script: string, vitestOnly = false) {
  // Check commands, not arguments to echo or labels such as "build-vitest-docs".
  const commands = script.match(/(?:[^;&|"'\n]|"[^"]*"|'[^']*')+/g) ?? []
  return commands.some((command) => {
    const words = (command.match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g) ?? []).map((w) => w.replace(/^(["'])([\s\S]*)\1$/, '$2'))
    while (words.length) {
      const word = words[0]!
      if (['--filter', '-F', '--dir', '-C', '--package', '-p'].includes(word)) words.splice(0, 2)
      else if (/^\w+=/.test(word) || word.startsWith('-') ||
        ['env', 'cross-env', 'exec', 'npx', 'pnpm', 'npm', 'yarn', 'bunx', 'dlx', 'run'].includes(word)) words.shift()
      else break
    }
    const [bin, ...args] = words
    if (!bin) return false
    if (vitestOnly) return basename(bin) === 'vitest'
    if (['node', 'tsx'].includes(basename(bin))) {
      for (const [i, arg] of args.entries()) {
        const evalFlag = /^(?:-e|-p|--eval|--print)(?:=(.*))?$/.exec(arg)
        const body = evalFlag?.[1] ?? (evalFlag ? args[i + 1] : undefined)
        if (body && checkDesktopFile(desktop + '/eval.ts', body.replace(/^(["'])([\s\S]*)\1$/, '$2')).length) return true
        if (['-r', '--require', '--import'].includes(arg) && forbiddenModule(args[i + 1] ?? '')) return true
      }
    }
    return forbiddenModule(bin.replace(/(?!^)@[^/]*$/, '')) || /^(?:vitest|jest|mocha|playwright|cypress|test-storybook)$/.test(basename(bin)) ||
      (basename(bin) === 'storybook' && args[0] === 'test') ||
      (basename(bin) === 'node' && args.some((arg) => arg === '--test' || /\/(?:vitest|jest|mocha)\//.test(arg)))
  })
}

export function checkTestManifest(dir: string, pkg: Manifest, hasConfig: boolean) {
  if (dir !== desktop) {
    return hasVitestTest(pkg) && pkg.devDependencies?.vitest && hasConfig ? []
      : ['统一使用 Vitest：声明 vitest 依赖、测试脚本与配置']
  }
  const problems = []
  for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'] as const) {
    for (const [id, version] of Object.entries(pkg[field] ?? {})) {
      const alias = /^npm:((?:@[^/]+\/)?[^@]+)/.exec(version)?.[1]
      if (forbiddenModule(id) || (alias && forbiddenModule(alias))) problems.push(`移除 ${field}.${id} 测试依赖`)
    }
  }
  for (const [name, script] of Object.entries(pkg.scripts ?? {})) {
    if (name === 'test' || invokesRunner(script)) problems.push(`移除 scripts.${name} 测试入口`)
  }
  for (const key of ['test', 'vitest', 'jest', 'playwright', 'mocha', 'cypress']) {
    if (Object.hasOwn(pkg, key)) problems.push(`移除 ${key} 测试配置`)
  }
  for (const entry of pkg.storybook?.addons ?? []) {
    const id = typeof entry === 'string' ? entry : entry.name
    if (addon.test(id)) problems.push(`移除 storybook.addons 中的 ${id}`)
  }
  return problems
}

export function checkDesktopFile(path: string, source = '') {
  if (!path.startsWith(desktop + '/')) return []
  const problems: { rule: string; message: string }[] = []
  const report = (rule: string, message: string) => problems.push({ rule, message })
  if (path.split('/').includes('__tests__') || /\.(?:test|spec)\./.test(basename(path)) || testkit.test(path)) {
    report('C10', 'desktop 不设自动化断言套件；移除测试文件或专用 testkit')
  }
  if (runnerConfig.test(basename(path))) report('C10', '移除测试 runner 配置')
  if (!/\.[cm]?[jt]sx?$/.test(path)) return problems

  const ts: typeof TS = requireDesktop('typescript')
  const tree = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true)
  let checker: TS.TypeChecker | undefined
  function localDeclaration(node: TS.Node) {
    // Resolve local aliases and shadowed names without loading the app or its dependencies.
    if (!checker) {
      const options = { noLib: true, noResolve: true, types: [], allowJs: true }
      checker = ts.createProgram([path], options, {
        ...ts.createCompilerHost(options), getSourceFile: file => file === path ? tree : undefined,
      }).getTypeChecker()
    }
    const symbol = ts.isShorthandPropertyAssignment(node.parent)
      ? checker.getShorthandAssignmentValueSymbol(node.parent) : checker.getSymbolAtLocation(node)
    return symbol?.declarations?.[0]
  }
  function initializer(node: TS.Node | undefined) {
    return node && ts.hasOnlyExpressionInitializer(node) ? node.initializer : undefined
  }
  function nameText(node: TS.Node | undefined) {
    return node && (ts.isIdentifier(node) || ts.isStringLiteralLike(node) || ts.isNumericLiteral(node) || ts.isPrivateIdentifier(node)) ? node.text : undefined
  }
  function storyNamespace(node: TS.Node | undefined, seen = new Set<TS.Node>()): boolean {
    if (!node || seen.has(node)) return false
    seen.add(node)
    if (ts.isAwaitExpression(node) || ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isNonNullExpression(node)) return storyNamespace(node.expression, seen)
    if (!ts.isIdentifier(node)) return importSpecifier(node)?.text === 'storybook/test'
    const decl = localDeclaration(node)
    if (!decl) return false
    if (ts.isNamespaceImport(decl)) return importSpecifier(decl.parent.parent)?.text === 'storybook/test'
    if (ts.isImportEqualsDeclaration(decl)) return importSpecifier(decl.moduleReference)?.text === 'storybook/test'
    return ts.isVariableDeclaration(decl) && storyNamespace(decl.initializer, seen)
  }
  function checkName(name: string | undefined) {
    if (name && storyAssertions.has(name)) report('C10', `移除 storybook/test 的 ${name}；play 仅用于操作与查询`)
  }
  function checkAddons(node: TS.Node | undefined, seen = new Set<TS.Node>()): void {
    if (!node || seen.has(node)) return
    seen.add(node)
    if (ts.isStringLiteralLike(node)) {
      if (addon.test(node.text)) report('C9', `移除 Storybook 测试 addon ${node.text}`)
    } else if (ts.isIdentifier(node)) {
      checkAddons(initializer(localDeclaration(node)), seen)
    } else if (ts.isObjectLiteralExpression(node)) {
      checkAddons(initializer(node.properties.find(p => nameText(p.name) === 'name')), seen)
    } else {
      ts.forEachChild(node, child => checkAddons(child, seen))
    }
  }
  // Only the exported config owns these keys; e.g. a proxy or an addon option may be named "test".
  function checkConfig(node: TS.Node | undefined, key: string, seen = new Set<TS.Node>()): void {
    if (!node || seen.has(node)) return
    seen.add(node)
    if (ts.isIdentifier(node)) return checkConfig(initializer(localDeclaration(node)), key, seen)
    if (ts.isObjectLiteralExpression(node)) {
      for (const prop of node.properties) {
        if (ts.isSpreadAssignment(prop)) checkConfig(prop.expression, key, seen)
        if (nameText(prop.name) !== key) continue
        if (key === 'test') report('C9', '移除 Vite 的 test 配置')
        else checkAddons(initializer(prop) ?? prop.name)
      }
    } else if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isNonNullExpression(node) || ts.isParenthesizedExpression(node)) {
      checkConfig(node.expression, key, seen)
    } else if (ts.isCallExpression(node)) {
      for (const arg of node.arguments) checkConfig(arg, key, seen)
    } else if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) {
      checkConfig(node.body, key, seen)
    } else if (ts.isBlock(node)) {
      for (const stmt of node.statements) if (ts.isReturnStatement(stmt)) checkConfig(stmt.expression, key, seen)
    } else if (ts.isConditionalExpression(node)) {
      checkConfig(node.whenTrue, key, seen)
      checkConfig(node.whenFalse, key, seen)
    }
  }
  function visit(node: TS.Node) {
    const id = importSpecifier(node)?.text
    if (id && (forbiddenModule(id) || testkit.test(id))) report('C10', `禁止导入 ${id}`)
    if (id === 'storybook/test') {
      const names = ts.isImportDeclaration(node) ? node.importClause?.namedBindings : ts.isExportDeclaration(node) ? node.exportClause : undefined
      for (const item of names && 'elements' in names ? names.elements : []) checkName(nameText(item.propertyName ?? item.name))
      if (ts.isExportDeclaration(node) && !(names && 'elements' in names)) report('C10', '从 storybook/test 按名导出，勿转发断言与替身')
      if (ts.isImportTypeNode(node)) checkName(nameText(node.qualifier))
    }
    if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      const key = ts.isPropertyAccessExpression(node) ? node.name.text : (ts.isStringLiteralLike(node.argumentExpression) ? node.argumentExpression.text : undefined)
      if (key && storyAssertions.has(key) && storyNamespace(node.expression)) checkName(key)
    }
    if (ts.isVariableDeclaration(node) && ts.isObjectBindingPattern(node.name) && storyNamespace(node.initializer)) {
      for (const item of node.name.elements) checkName(nameText(item.propertyName ?? item.name))
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        ts.isObjectLiteralExpression(node.left) && storyNamespace(node.right)) {
      for (const prop of node.left.properties) checkName(nameText(prop.name))
    }
    if (ts.isExportAssignment(node)) {
      if (path === desktop + '/.storybook/main.ts') checkConfig(node.expression, 'addons')
      if (/\/vite\.config\.[cm]?[jt]s$/.test(path)) checkConfig(node.expression, 'test')
    }
    ts.forEachChild(node, visit)
  }
  visit(tree)
  return problems
}
