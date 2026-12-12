import { posix } from 'node:path'
import { syntax, ts } from '../lib/ast.mts'
import type * as TS from 'typescript'
import { report } from '../lib/report.mts'
export { read } from '../lib/inputs.mts'
const guides = {
  'workspace-catalog-deps': ['C1', 'C3'],
  'monorepo-package-exports': ['C2', 'C4', 'C8'],
  'package-dag-and-ssot': ['C5', 'C7', 'C11', 'C22', 'C25', 'C26'],
  'typescript-erasable-esm': ['C6', 'C20', 'C23', 'C24'],
  'deterministic-tests': ['C9', 'C28'],
  'test-organization-and-testkits': ['C10'],
  'protocol-contract-boundaries': ['C12'],
  'desktop-ui-primitives-and-overrides': ['C13'],
  'desktop-accessibility': ['C14'],
  'desktop-design-tokens-and-stories': ['C15', 'C16', 'C17', 'C18', 'C19'],
  'branch-and-fast-verify': ['C21', 'PLAN'],
  'truth-sync-and-adr-hygiene': ['DOC-ADR', 'DOC-LINK', 'DOC-STALE-ARCH'],
}
const guidance = Object.fromEntries(Object.entries(guides).flatMap(([guide,codes]) => codes.map(code => [code,guide])))
export function fail(dir: string, code: string, fix: string, guide = guidance[code]) {
  report('error', dir, code, fix, '— pnpm guidance retrieve', guide)
}

export function checkIsolationRules(tree: TS.SourceFile) {
  const file = tree.fileName
  if (/^apps\/(?:desktop\/src|server\/src\/runtime)\//.test(file)) {
    for (const {spec} of syntax(tree).references) {
      if (!spec.text.startsWith('.')) continue
      const target = posix.join(posix.dirname(file), spec.text)
      if (/^apps\/server\/src\/providers\/(?!__tests__\/)[^/]+\//.test(target))
        fail(file, 'C26', '通用层不得依赖具体驱动：' + spec.text)
    }
  }
  if (/^(?:apps\/server|packages\/[^/]+|scripts)\//.test(file) && /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(file)) checkWallClock(tree)
}

function checkWallClock(tree: TS.SourceFile) {
  const timers = new Set(['setTimeout', 'setInterval', 'setImmediate'])
  const aliases = new Set<string>()
  const namespaces = new Set(['globalThis', 'global'])
  for (const {node, spec} of syntax(tree).references) {
    if (!ts.isImportDeclaration(node) || !/^(?:node:)?timers(?:\/promises)?$/.test(spec.text)) continue
    const bindings = node.importClause?.namedBindings
    if (bindings && ts.isNamespaceImport(bindings)) namespaces.add(bindings.name.text)
    if (bindings && ts.isNamedImports(bindings)) for (const entry of bindings.elements)
      if (timers.has((entry.propertyName ?? entry.name).text)) aliases.add(entry.name.text)
  }
  const calls = syntax(tree).nodes.filter(ts.isCallExpression)
  for (const call of calls) {
    const fn = call.expression
    const selector = fn.getText(tree)
    if (!(ts.isIdentifier(fn) && (timers.has(fn.text) || aliases.has(fn.text)) ||
      ts.isPropertyAccessExpression(fn) && namespaces.has(fn.expression.getText(tree)) && timers.has(fn.name.text) ||
      selector === 'Effect.sleep')) continue
    // Look within the enclosing test, not across unrelated tests in the file.
    let test: TS.Node | undefined = call.parent
    while (test && !(ts.isCallExpression(test) && /^(?:it|test)(?:\.|$)/.test(test.expression.getText(tree)))) test = test.parent
    if (test && (selector === 'Effect.sleep' && ts.isCallExpression(test) && test.expression.getText(tree) === 'it.effect' ||
      calls.some(other => other.pos >= test.pos && other.end <= test.end &&
        ((other.expression.getText(tree) === 'vi.useFakeTimers' && other.end <= call.pos && !calls.some(reset => reset.pos > other.end && reset.end <= call.pos && reset.expression.getText(tree) === 'vi.useRealTimers')) || selector === 'Effect.sleep' &&
          /^TestClock\./.test(other.expression.getText(tree)))))) continue
    const callback = call.arguments[0]
    if (callback && (ts.isArrowFunction(callback) || ts.isFunctionExpression(callback)) &&
      calls.some(other => other.pos >= callback.pos && other.end <= callback.end && other.expression.getText(tree) === 'reject')) continue
    fail(tree.fileName + ':' + (tree.getLineAndCharacterOfPosition(call.getStart(tree)).line + 1),
      'C28', '不要靠墙钟猜测异步状态；等待实际事件或推进受控时钟')
  }
}
