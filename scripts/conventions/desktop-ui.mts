import { read, fail } from './shared.mts'
import type * as TS from 'typescript'
import { createRequire } from 'node:module'
import { checkTokens } from '../design-tokens.mts'
import { globSync } from 'node:fs'
// Use the desktop compiler so TSX, comments and strings follow the same grammar as the app.
export const ts: typeof TS = createRequire(new URL('../../apps/desktop/package.json', import.meta.url))('typescript')
let guards: ReturnType<typeof checkTokens>['guards']
try {
  guards = checkTokens().guards
} catch (error) {
  console.error((error as Error).message, '— pnpm guidance retrieve desktop-design-tokens-and-stories')
  process.exit(1)
}

const palettes = guards.forbiddenTailwindPalettes.join('|')
const paletteClass = new RegExp(`^(?:bg|text|border|ring|fill|stroke|outline|divide|from|via|to)-(?:${palettes})-\\d+$`)
const literalColor = /#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{4}|[\da-f]{3})(?![\w-])|\b(?:rgba?|hsla?)\(/i
// Bind local class/style constants (including CVA variants) without loading the dependency graph.
export const desktopTsx = ts.createProgram(globSync('apps/desktop/src/**/*.tsx'), { noResolve: true, noLib: true, types: [], jsx: ts.JsxEmit.Preserve })
export const checker = desktopTsx.getTypeChecker()

export function checkStyleExpression(node: TS.Node | undefined, kind: string, tree: TS.SourceFile, seen: Set<TS.Node>) {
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
      const utility = token.split(/:(?![^[\]]*\])/).at(-1)!.replace(/^!|!$/g, '')
      const base = utility.split('/')[0]!
      if (paletteClass.test(base) || (utility.includes('[') && literalColor.test(utility))) {
        fail(location, 'C15', `${token} 使用默认色板或字面色值；改用语义 Token`, 'desktop-design-tokens-and-stories')
      }
      if (guards.forbiddenUtilities.some((rule) => rule.endsWith('-') ? base.startsWith(rule) : base === rule)) {
        fail(location, 'C16', `${token} 属于视觉禁区；移除渐变、transition-all 或使用语义阴影`, 'desktop-design-tokens-and-stories')
      }
      if (utility === 'shadow-[var(--popover-shadow)]') {
        fail(location, 'C16', `${token} 属于散写阴影；改用 shadow-popover 或 popoverSurfaceClass`, 'desktop-design-tokens-and-stories')
      }
      if (!tree.fileName.includes('/components/ui/') && (base.startsWith('duration-[') || base.startsWith('ease-['))) {
        fail(location, 'C19', `${token} 禁止在业务层散写任意时长/缓动；改用 L2 动效 Trait 或 components/ui 原语`, 'desktop-design-tokens-and-stories')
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
// Composite gamma-encoded sRGB before converting each channel to linear light.
function luminance(rgb: number[]) {
  return rgb.map((c) => c / 255).map((c) => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i]!, 0)
}
const tokenFile = 'apps/desktop/src/styles/tokens.css'
const css = read(tokenFile).replace(/\/\*[\s\S]*?\*\//g, '')
for (const theme of ['dark', 'light']) {
  const block = css.split(`:root[data-theme="${theme}"]`)[1]?.split('}')[0] ?? ''
  const tokens: Record<string, string> = Object.fromEntries([...block.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(m => m.slice(1)))
  const rgb = (name: string) => /^#[\da-f]{6}$/i.test(tokens[name] ?? '') ? tokens[name]!.slice(1).match(/../g)!.map((c: string) => parseInt(c, 16)) : null
  for (const bg of ['bg-canvas','bg-surface','bg-subtle']) {
    for (const fg of ['text-primary','text-secondary','text-muted','accent-sage','accent-amber','accent-danger','accent-stale','accent-blue']) {
      const front = rgb(fg), back = rgb(bg)
      function check(base: number[] | null, description: string) {
        const a = front && luminance(front), b = base && luminance(base)
        const ratio = a != null && b != null ? (Math.max(a,b)+0.05)/(Math.min(a,b)+0.05) : null
        if (ratio == null || ratio < 4.5) fail(tokenFile,'C14',`${theme}: ${fg} / ${description}: ${ratio ?? 'N/A (missing or invalid token)'}`, 'desktop-accessibility')
      }
      check(back,bg)
      if (fg.startsWith('accent-')) {
        const soft = tokens[fg+'-soft']?.match(/^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([\d.]+)\s*\)$/)?.slice(1).map(Number)
        const valid = soft && soft.slice(0,3).every((c: number) => c <= 255) && soft[3]! >= 0 && soft[3]! <= 1
        check(valid && back ? back.map((c,i) => soft[i]!*soft[3]!+c*(1-soft[3]!)) : null, fg+'-soft on '+bg)
      }
    }
  }
}

