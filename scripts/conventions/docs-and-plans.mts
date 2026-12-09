import { read, fail } from './shared.mts'
import { createAnchorChecker, relativeMarkdownLinks, sameFileMarkdownAnchors } from '../markdown-links.mts'
import { existsSync, globSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { parsePlan } from '../lib/plan-frontmatter.mts'

for (const path of globSync('docs/plans/{active,archive}/*/PLAN.md')) {
  try { parsePlan(read(path), path) }
  catch (error) { fail(path, 'PLAN', (error as Error).message, 'branch-and-fast-verify') }
}

for (const path of globSync('scripts/**/*.{mjs,js,cjs,py}')) {
  fail(path, 'C20', '根 scripts/ 统一使用 .mts，禁止新增或保留 .mjs/.js/.cjs/.py', 'typescript-erasable-esm')
}

for (const hook of globSync('.githooks/*')) {
  if (!existsSync(hook)) continue
  const body = read(hook)
  for (const [, rel] of body.matchAll(/\$ROOT\/(scripts\/[^\s"']+)/g)) {
    if (rel && !existsSync(rel)) fail(hook, 'C21', 'Git Hook 引用了不存在的脚本路径：' + rel, 'branch-and-fast-verify')
  }
}

const hasAnchor = createAnchorChecker(read)
const documentation = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z', '--',
  'docs/*.md', '**/DOCUMENTATION.md',
  'AGENTS.md', 'apps/AGENTS.md', 'artifacts/AGENTS.md', 'packages/AGENTS.md', 'ui-design/AGENTS.md',
  '.agents/AGENTS.md', '.agents/README.md', '.agents/mcp/README.md', ':(glob).agents/notes/*.md',
  '.agents/policies/README.md', '.agents/servers/README.md', ':(glob).agents/servers/*/README.md',
  ':(exclude)docs/plans/archive/**', ':(exclude,glob)docs/refs/**/raw/**',
  ':(exclude)Reference/**', ':(exclude)SourceProject/**',
], { encoding: 'utf8' })
for (const file of documentation.split('\0')) {
  if (!file || !existsSync(file)) continue
  const content = read(file)
  for (const url of relativeMarkdownLinks(content)) {
    const hashIndex = url.indexOf('#')
    const rawPath = hashIndex === -1 ? url : url.slice(0, hashIndex)
    const fragment = hashIndex === -1 ? '' : url.slice(hashIndex + 1)
    const target = join(dirname(file), decodeURIComponent(rawPath.split('?')[0]!))
    if (!existsSync(target)) {
      fail(file, 'DOC-LINK', '相对链接目标不存在：' + url, 'branch-and-fast-verify')
    } else if (fragment && target.endsWith('.md') && !hasAnchor(target, fragment)) {
      fail(file, 'DOC-LINK', 'Markdown 锚点不存在：' + url, 'truth-sync-and-adr-hygiene')
    }
  }
  for (const fragment of sameFileMarkdownAnchors(content)) {
    if (!hasAnchor(file, fragment)) {
      fail(file, 'DOC-LINK', '页内 Markdown 锚点不存在：#' + fragment, 'truth-sync-and-adr-hygiene')
    }
  }
}

const diagramIndex = 'docs/architecture/diagrams/index.md'
const topics = new Set(relativeMarkdownLinks(read(diagramIndex)).map(link => join(dirname(diagramIndex), link.split('#')[0]!)))
for (const topic of globSync('docs/architecture/[0-9][0-9]-*.md')) {
  if (!topics.has(topic)) fail(diagramIndex, 'DOC-LINK', '未收录架构专题：'+topic, 'truth-sync-and-adr-hygiene')
}

const adrFiles = globSync('docs/decisions/0*.md').sort()
const adrReadme = 'docs/decisions/README.md'
if (existsSync(adrReadme)) {
  const readmeText = read(adrReadme)
  const adrByNumber = new Map(adrFiles.map(file => [basename(file).slice(0, 4), file]))
  const adrTextByNumber = new Map(adrFiles.map(file => [basename(file).slice(0, 4), read(file)]))
  const adrTokenRe = /^(?:[、,/与和\s]|and\b)*(?:\[\s*ADR\s+(0\d{3})\s*\]\((0\d{3}-[\w-]+\.md)(?:#[^)]+)?\)|ADR\s+(0\d{3})\b|(0\d{3})\b)/i
  const amendTriggerRe = /\b(?:amends|supersedes)\b[）)*\s]*/gi
  const parseAmendedAdrNumbers = (text: string, selfNumber: string) => {
    const amended = new Set<string>()
    const lines = text.split(/\r?\n/)
    let inBulletList = false
    for (const line of lines) {
      if (inBulletList) {
        const bullet = line.match(/^\s*-\s+(?:\[\s*ADR\s+(0\d{3})\s*\]\((0\d{3}-[\w-]+\.md)(?:#[^)]+)?\)|ADR\s+(0\d{3})\b)/i)
        if (bullet) {
          const num = bullet[1] ?? bullet[3]
          if (num && num !== selfNumber && adrByNumber.has(num)) amended.add(num)
          continue
        }
        inBulletList = false
      }
      if (/\b(?:amends|supersedes)\b[）)*\s]*[:：]\s*$/i.test(line)) {
        inBulletList = true
        continue
      }
      for (const trigger of line.matchAll(amendTriggerRe)) {
        let rest = line.slice((trigger.index ?? 0) + trigger[0].length)
        while (rest.length > 0) {
          const match = rest.match(adrTokenRe)
          if (!match) break
          const num = match[1] ?? match[3] ?? match[4]
          if (num && num !== selfNumber && adrByNumber.has(num)) amended.add(num)
          rest = rest.slice(match[0].length)
        }
      }
    }
    return amended
  }
  for (const file of adrFiles) {
    const name = basename(file)
    const selfNumber = name.slice(0, 4)
    if (!readmeText.includes(name)) {
      fail(adrReadme, 'DOC-ADR', `未登记 ADR：${name}`, 'truth-sync-and-adr-hygiene')
    }
    for (const targetNumber of parseAmendedAdrNumbers(adrTextByNumber.get(selfNumber)!, selfNumber)) {
      const targetFile = adrByNumber.get(targetNumber)!
      if (!adrTextByNumber.get(targetNumber)!.includes(name)) {
        fail(targetFile, 'DOC-ADR', `缺少指向修订 ADR ${name} 的双向反链`, 'truth-sync-and-adr-hygiene')
      }
    }
  }
}
